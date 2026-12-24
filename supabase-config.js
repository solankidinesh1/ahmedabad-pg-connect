window.PG_CONNECT_CONFIG = {
  url: 'https://zxqhyqkxvcpchqqgxiuu.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp4cWh5cWt4dmNwY2hxcWd4aXV1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwOTEyMzMsImV4cCI6MjExMzY2NzIzM30.48xc7oMsz8QJXLWAI4hM5lygqFbFfWc69AHHoAT22RI'
};
window.pgSupabase = window.supabase.createClient(window.PG_CONNECT_CONFIG.url, window.PG_CONNECT_CONFIG.anonKey);
