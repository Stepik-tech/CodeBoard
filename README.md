# Branchline 0.1.0
Early access: project workspaces, accounts, tasks, invitation links, shared discussions and attachments. Node.js + PostgreSQL. Set DATABASE_URL and run npm install && npm start. Existing CodeBoard tables are untouched. Files up to 10 MiB are stored in PostgreSQL; images, text, supported video and audio preview in browser. Messages poll every 3 seconds. GitHub links are manual, no integration or monitoring yet. No email verification or password recovery. Not production security-audited.

## 0.2.0
Project overview, editable project metadata, searchable project list, file library and task counters. All data is persisted in the same database. GitHub repository links remain manual.

## 0.3.0
Account profile, avatar, saved theme, session controls, inline media and on-demand public GitHub repository data. Existing task data is retained; task counters are removed from main overview. No OAuth or Railway monitoring yet. Account fields are private to the signed-in user; no public profile directory yet.
