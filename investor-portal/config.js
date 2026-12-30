/* Connection to the investor login service (Supabase).
   Both values are public by design: the key only lets a browser ask to sign in, and the
   database rules decide what each signed-in person may see. The secret key is never here.
   While these are empty, the portal stays closed and says online access is not open yet. */
window.WYC_SUPABASE = {
  url: 'https://vmgyphokjnhesyhdjeme.supabase.co',
  key: 'sb_publishable_sPEF1vTM6ZUGl2TZ-C4Kuw_xiwnjsFi'
};

/* What investors can see. false hides it for every investor at once; true brings it back. Nothing stored is deleted.
   statements: the Documents tab and every mention of monthly statements.   agreements: every mention of the signed agreement. */
window.WYC_SHOW = { statements: false, agreements: false };
