<script lang="ts">
  import Contour from '$lib/ui/Contour.svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { db, MAX_PASSWORD_LEN, MAX_USERNAME_LEN, MIN_PASSWORD_LEN, sanitizePasswordInput, sanitizeUsernameInput, validateUsername } from '$lib/db';
  import { isNativeApp } from '$lib/native';
  import Logo from '$lib/ui/Logo.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  /** The first screen. New people land on sign-up, returning ones on sign-in. */
  const app = useApp();
  let shown = $state(false);
  let free = $state<'unknown' | 'checking' | 'free' | 'taken'>('unknown');
  const joining = $derived(app.authMode === 'signup');
  const nameProblem = $derived(app.authUsername ? validateUsername(app.authUsername) : null);
  $effect(() => {
    const name = app.authUsername;
    free = 'unknown';
    if (!joining || !name || validateUsername(name)) return;
    free = 'checking';
    let current = true;
    const timer = setTimeout(() => db.isUsernameAvailable(name).then((ok) => { if (current) free = ok ? 'free' : 'taken'; }, () => { if (current) free = 'unknown'; }), 400);
    return () => { current = false; clearTimeout(timer); };
  });
  const nameHelp = $derived(!joining ? '' : nameProblem && app.authUsername.length > 2 ? nameProblem : free === 'checking' ? 'Checking…' : free === 'free' ? `${app.authUsername} is free` : free === 'taken' ? 'Someone has this name. Sign in if it is you.' : '3 to 24 letters, numbers or underscores');
  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (joining) app.authConfirmPassword = app.authPassword;
    void app.handleUsernameAuth();
  }
  const POINTS = [
    ['Log a set with one tap', 'Your last session, the target and the rest timer are already there.'],
    ['Any routine', 'Weekly or on a cycle, your own exercises or over 400 built in.'],
    ['Know what to lift next', 'Loads and sets follow what you did, how you slept and how you feel.'],
    ['Works without a signal', 'Train offline. Everything syncs when you are back.'],
    ['Yours', 'Free and open source. No email, no ads. Export everything at any time.']
  ];
</script>
<svelte:head><title>{joining ? 'Create an account' : 'Sign in'} · Lift Tracker</title></svelte:head>
<main class="gate">
  <section class="pitch">
    <div class="backdrop"><Contour seed="Push" /></div>
    <div class="brand"><Logo size={30} /><span class="b">Lift Tracker</span></div>
    <h1><span>Plan.</span> <span>Lift.</span> <span>Repeat.</span></h1>
    <ul class="desk">{#each POINTS as [title, text]}<li><h3>{title}</h3><p class="small">{text}</p></li>{/each}</ul>
    {#if !isNativeApp()}<p class="small desk"><a href="/api">API and documentation</a></p>{/if}
  </section>
  <section class="form stack">
    <h2 class="big">{joining ? 'Create an account' : 'Welcome back'}</h2>
    <form class="stack" onsubmit={submit} novalidate>
      <div class="stack" style="gap:6px"><label class="small b" for="username">Username</label>
        <input id="username" name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" maxlength={MAX_USERNAME_LEN} aria-describedby="name-help"
          value={app.authUsername} oninput={(e) => { app.authUsername = e.currentTarget.value = sanitizeUsernameInput(e.currentTarget.value); app.authError = null; }} />
        {#if nameHelp}<span class="small" id="name-help" role="status">{nameHelp}</span>{/if}</div>
      <div class="stack" style="gap:6px"><label class="small b" for="password">Password</label>
        <div class="secret"><input id="password" name="password" type={shown ? 'text' : 'password'} autocomplete={joining ? 'new-password' : 'current-password'} autocapitalize="none" spellcheck="false" enterkeyhint="go" maxlength={MAX_PASSWORD_LEN} aria-describedby="password-help"
            value={app.authPassword} oninput={(e) => { app.authPassword = e.currentTarget.value = sanitizePasswordInput(e.currentTarget.value); app.authError = null; }} />
          <button type="button" class="btn" aria-pressed={shown} onclick={() => shown = !shown}>{shown ? 'Hide' : 'Show'}</button></div>
        {#if joining}<span class="small" id="password-help">At least {MIN_PASSWORD_LEN} characters. There is no email on file, so a lost password cannot be recovered. Save it somewhere.</span>{/if}</div>
      <Notice text={app.authError} />
      <button type="submit" class="btn hot big wide" disabled={app.signingIn || !app.authUsername || app.authPassword.length < (joining ? MIN_PASSWORD_LEN : 1) || (joining && (!!nameProblem || free === 'taken'))}>{app.signingIn ? joining ? 'Creating…' : 'Signing in…' : joining ? 'Create account' : 'Sign in'}</button>
    </form>
    <p class="row wrap">{joining ? 'Already have an account?' : 'New here?'} <button type="button" class="link auth-mode-switch" onclick={() => { app.setAuthMode(joining ? 'signin' : 'signup'); shown = false; }}>{joining ? 'Sign in' : 'Create an account'}</button></p>
    {#if !isNativeApp()}<a class="btn wide" href="/demo" data-sveltekit-reload>Try it without an account</a>{/if}
  </section>
</main>
<style>
  .gate { min-height: 100dvh; display: flex; flex-direction: column; max-width: 520px; margin: 0 auto; }
  .pitch { overflow:clip; position: relative; flex: 1 1 300px; min-height: 270px; display: flex; flex-direction: column; justify-content: space-between; padding: calc(var(--safe-t) + 18px) 20px 18px; isolation: isolate; background: radial-gradient(ellipse at 72% 56%,#154e87, #061d3a 32%,transparent 65%); border-radius: 0 0 30px 30px; }

  .backdrop { position:absolute; z-index:-1; inset: 0; mask-image:linear-gradient(55deg, #0002 8%, #0005 30%, #000 62%); }
  .brand { position: relative; display: flex; align-items: center; gap: 9px; } .pitch h1 { position:relative; font-family:var(--display); text-transform:uppercase; font-size: 2.5rem; line-height: .96; font-weight: 540; letter-spacing: -.05em; text-shadow: 0 2px 18px #000; } .pitch h1 span { display: block; white-space: nowrap; }
  .form { padding: 20px 20px calc(var(--safe-b) + 22px); }
  .secret { position: relative; } .secret input { padding-right: 84px; } .secret .btn { position: absolute; right: 4px; top: 4px; min-height: 34px; padding-inline: 12px; border-radius: 9px; }
  .desk { display: none; }

  @media (min-width: 900px) {
    .backdrop { mask-image:linear-gradient(90deg,#0002,#0009 62%,#000); }
    .gate { max-width: none; display: grid; grid-template-columns: 1.35fr 1fr; }
    .pitch { padding: 40px 48px; border-radius: 0 40px 40px 0; }  .pitch h1 { font-size: clamp(3rem, 6vw, 6.8rem); }
    .pitch .desk { position: relative; display: grid; grid-template-columns: repeat(auto-fit,minmax(125px,1fr)); gap: 20px; margin: auto 0 16px; } .pitch h1 + .desk { margin-top: 0; } .pitch h1 { margin: auto 0 48px; } p.desk { display: block !important; margin: 0 !important; }
    .form { padding: 48px; justify-content: center; max-width: 480px; width: 100%; margin: 0 auto; gap: 16px; }
  }
</style>
