# SkillSwap Web Project

This repository contains the SkillSwap full-stack web project.

## Setup

1. Install dependencies:

   npm install

2. Copy environment template and add your keys:

   copy .env.example .env

3. Start server:

   npm start

Server default port is `5500`.

## Git Upload Steps

Run these commands in this folder (`web dev`):

```bash
git init
git add .
git commit -m "Initial project upload"
git branch -M main
git remote add origin <YOUR_GIT_REPO_URL>
git push -u origin main
```

## Notes

- `.env` is ignored for safety.
- Files inside `uploads/` are ignored and not pushed to Git.
- Share `.env.example` with teammates instead of `.env`.
