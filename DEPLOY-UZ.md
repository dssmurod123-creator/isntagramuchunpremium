# Insta Premium — deploy guide

This is a Node.js/Express application, not a static-only frontend.
Deploy it to a Node.js host (for example Railway), not a static drag-and-drop host.

Required environment variables:
- SESSION_SECRET: long random secret
- ADMIN_LOGIN: administrator login
- ADMIN_PASSWORD: strong unique administrator password
- DATA_DIR: /data (when using a persistent volume)
- NODE_ENV: production

Start command: npm start

For Railway:
1. Create a new project and deploy this folder/repository.
2. Add the environment variables above.
3. Attach a persistent volume mounted at /data.
4. Set DATA_DIR=/data.
5. Generate a public domain in the service networking settings.

The existing data/db.json was intentionally excluded from this deployment archive
so private user/order records are not accidentally published. A fresh database
will be created on first run.

Never put Instagram passwords into this site. The app's README explains that
it uses a separate password for this site's own account.
