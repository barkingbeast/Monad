-- ====================================================================
-- PATCH MIGRATION: Fix auto-refund expiry preservation & settlement guards
-- ====================================================================
-- Safe to run on an existing Supabase project (does NOT drop tables or data).
-- Run this in Supabase Dashboard > SQL Editor.
--
-- Fixes:
-- 1. unlock_allowance no longer wipes locked_at when unsettled voucher
--    funds still remain in escrow after an early reconnect.
-- 2. lock_allowance preserves earliest locked_at when topping up an
--    existing lock and returns lockedAt.
-- 3. settle_voucher_batch checks voucher expiry, lock expiry, and
--    sufficient locked balance before crediting the merchant, and clears
--    locked_at when locked reaches 0.

-- Ensure locked_at column exists
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ DEFAULT NULL;

-- 1. Updated lock_allowance
CREATE OR REPLACE FUNCTION lock_allowance(p_address TEXT, p_amount NUMERIC)
RETURNS JSONB AS $$
DECLARE
  v_current_bal NUMERIC;
  v_new_bal NUMERIC;
  v_new_locked NUMERIC;
  v_locked_at TIMESTAMPTZ;
BEGIN
  SELECT balance INTO v_current_bal 
  FROM users 
  WHERE LOWER(address) = LOWER(p_address)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;

  IF v_current_bal < p_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient on-chain balance to lock');
  END IF;

  UPDATE users 
  SET balance = balance - p_amount,
      locked = locked + p_amount,
      locked_at = COALESCE(locked_at, now())
  WHERE LOWER(address) = LOWER(p_address)
  RETURNING balance, locked, locked_at INTO v_new_bal, v_new_locked, v_locked_at;

  RETURN jsonb_build_object(
    'success', true, 
    'balance', v_new_bal, 
    'locked', v_new_locked,
    'lockedAt', v_locked_at
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Updated unlock_allowance (preserves locked_at while unsettled funds remain)
CREATE OR REPLACE FUNCTION unlock_allowance(p_address TEXT, p_remaining NUMERIC)
RETURNS JSONB AS $$
DECLARE
  v_locked NUMERIC;
  v_locked_at TIMESTAMPTZ;
  v_is_expired BOOLEAN;
  v_safe_remaining NUMERIC;
  v_refund NUMERIC;
  v_auto_refunded NUMERIC;
  v_new_locked NUMERIC;
  v_new_locked_at TIMESTAMPTZ;
  v_new_bal NUMERIC;
BEGIN
  SELECT locked, locked_at INTO v_locked, v_locked_at
  FROM users
  WHERE LOWER(address) = LOWER(p_address)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;

  v_safe_remaining := GREATEST(0, COALESCE(p_remaining, 0));
  v_is_expired := (v_locked_at IS NOT NULL AND v_locked_at < (now() - INTERVAL '1 hour'));

  IF v_is_expired THEN
    v_refund := v_locked;
    v_auto_refunded := GREATEST(0, v_locked - v_safe_remaining);
  ELSE
    v_refund := LEAST(v_safe_remaining, v_locked);
    v_auto_refunded := 0;
  END IF;

  v_new_locked := v_locked - v_refund;

  UPDATE users
  SET balance = balance + v_refund,
      locked = v_new_locked,
      locked_at = CASE WHEN v_new_locked > 0 THEN locked_at ELSE NULL END
  WHERE LOWER(address) = LOWER(p_address)
  RETURNING balance, locked, locked_at INTO v_new_bal, v_new_locked, v_new_locked_at;

  RETURN jsonb_build_object(
    'success', true,
    'balance', v_new_bal,
    'locked', v_new_locked,
    'lockedAt', v_new_locked_at,
    'refunded', v_refund,
    'autoRefunded', v_auto_refunded,
    'expired', v_is_expired
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Updated settle_voucher_batch (prevents claiming expired/refunded vouchers)
CREATE OR REPLACE FUNCTION settle_voucher_batch(p_merchant TEXT, p_vouchers JSONB)
RETURNS JSONB AS $$
DECLARE
  v_voucher JSONB;
  v_payer TEXT;
  v_amount NUMERIC;
  v_nonce TEXT;
  v_sig TEXT;
  v_expiry_text TEXT;
  v_expiry TIMESTAMPTZ;
  v_payer_locked NUMERIC;
  v_payer_locked_at TIMESTAMPTZ;
  v_total NUMERIC := 0;
  v_settled_count INTEGER := 0;
  v_skipped_count INTEGER := 0;
  v_hash TEXT := '0x' || encode(gen_random_bytes(32), 'hex');
BEGIN
  FOR v_voucher IN SELECT * FROM jsonb_array_elements(p_vouchers)
  LOOP
    v_payer := v_voucher->>'payerAddress';
    v_amount := (v_voucher->>'amount')::NUMERIC;
    v_nonce := v_voucher->>'nonce';
    v_sig := v_voucher->>'signature';
    v_expiry_text := v_voucher->>'expiry';

    IF v_amount IS NULL OR v_amount <= 0 OR v_nonce IS NULL OR v_payer IS NULL THEN
      v_skipped_count := v_skipped_count + 1;
      CONTINUE;
    END IF;

    IF EXISTS (SELECT 1 FROM transactions WHERE nonce = v_nonce) THEN
      v_skipped_count := v_skipped_count + 1;
      CONTINUE;
    END IF;

    IF v_expiry_text IS NOT NULL AND v_expiry_text <> '' THEN
      BEGIN
        v_expiry := v_expiry_text::TIMESTAMPTZ;
        IF v_expiry < now() THEN
          v_skipped_count := v_skipped_count + 1;
          CONTINUE;
        END IF;
      EXCEPTION WHEN invalid_datetime_format OR invalid_text_representation OR datetime_field_overflow THEN
        v_skipped_count := v_skipped_count + 1;
        CONTINUE;
      END;
    END IF;

    SELECT locked, locked_at INTO v_payer_locked, v_payer_locked_at
    FROM users
    WHERE LOWER(address) = LOWER(v_payer)
    FOR UPDATE;

    IF NOT FOUND
       OR v_payer_locked < v_amount
       OR (v_payer_locked_at IS NOT NULL AND v_payer_locked_at < (now() - INTERVAL '1 hour'))
    THEN
      v_skipped_count := v_skipped_count + 1;
      CONTINUE;
    END IF;

    UPDATE users 
    SET locked = locked - v_amount,
        locked_at = CASE WHEN (locked - v_amount) > 0 THEN locked_at ELSE NULL END
    WHERE LOWER(address) = LOWER(v_payer);

    INSERT INTO transactions(merchant_address, payer_address, amount, nonce, signature, tx_hash)
    VALUES (p_merchant, v_payer, v_amount, v_nonce, v_sig, v_hash);

    v_total := v_total + v_amount;
    v_settled_count := v_settled_count + 1;
  END LOOP;

  IF v_total > 0 THEN
    UPDATE users 
    SET balance = balance + v_total 
    WHERE LOWER(address) = LOWER(p_merchant);
  END IF;

  RETURN jsonb_build_object(
    'success', true, 
    'txHash', CASE WHEN v_settled_count > 0 THEN v_hash ELSE NULL END, 
    'totalSettled', v_total,
    'settledCount', v_settled_count,
    'skippedCount', v_skipped_count,
    'message', CASE
      WHEN v_settled_count = 0 THEN 'No valid vouchers settled (expired, already settled, or refunded)'
      WHEN v_skipped_count > 0 THEN 'Partial batch settled; some vouchers were expired, duplicate, or refunded'
      ELSE 'Batch settled successfully on Monad'
    END
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
