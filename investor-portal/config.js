/* Connection to the investor login service (Supabase).
   Both values are public by design: the key only lets a browser ask to sign in, and the
   database rules decide what each signed-in person may see. The secret key is never here.
   While these are empty, the portal stays closed and says online access is not open yet. */
window.WYC_SUPABASE = {
  url: '',  // e.g. https://abcdefghijklmnop.supabase.co
  key: ''   // the project's publishable (or legacy anon) key
};
