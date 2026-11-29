/* Nestling backup server config.
   Records are backed up to Nestling's own server (server.js → SQLite database).
   - SYNC_ENABLED = false keeps Nestling fully local to this phone/browser (no backup).
   - API_BASE = ''  means "the same server that serves the app" (laptop: http://localhost:5050).
     When the server moves to a VPS, put its address here, e.g. 'https://api.example.com'. */
export const SYNC_ENABLED = true;
export const API_BASE = '';
