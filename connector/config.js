// Public, browser-safe configuration for GK Connector Bridge.
// Only the Supabase project URL and the PUBLIC anon/publishable key live here.
// NEVER put the service_role key, OAuth secrets, or user tokens in this file.
window.APP_CONFIG = {
  SUPABASE_URL: "https://mynmvwgrpuhodigffofw.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im15bm12d2dycHVob2RpZ2Zmb2Z3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NjMwNjYsImV4cCI6MjExMTUzOTA2Nn0._zzdImYPDcyA0t3ZrR1q4VdchqtmNnl_Iza59Z_ncoI",
  // Voice Queue (ElevenLabs pipeline) is PAUSED, not removed.
  // Set to true (and delete the VOICE_QUEUE_PAUSED row in app_secrets,
  // and re-schedule the voice-queue-daily cron) to switch it back on.
  FEATURES: {
    voiceQueue: false
  }
};
