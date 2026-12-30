/* AD Billing Pro - settings you may change. Built by Smart Kanha Tech.
   Nothing secret belongs here: this file is public when hosted on GitHub Pages.
   The Google OAuth client ID is NOT a secret (see SETUP.md). */
window.APP_CONFIG = {
  // Paste the OAuth Client ID from Google Cloud here (looks like 123456-abc.apps.googleusercontent.com).
  // Leave empty to run in "this device only" mode.
  GOOGLE_CLIENT_ID: '1075292537748-oevhijcurpftbesv9h7jeirudf93u3nd.apps.googleusercontent.com',

  // Only these Google accounts may connect. Leave [] to allow any account (each account still only sees its own Drive).
  ALLOWED_EMAILS: ['adfor360@gmail.com'],

  // Name of the data file created in the user's Google Drive
  DRIVE_FILE_NAME: 'AD-Billing-Data.json',

  // Dated backups kept in Drive
  BACKUP_PREFIX: 'AD-Billing-Backup-',
  BACKUP_KEEP: 14
};
