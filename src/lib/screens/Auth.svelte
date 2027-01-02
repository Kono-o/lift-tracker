<script lang="ts">
  import { tick } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { db, MAX_PASSWORD_LEN, MAX_USERNAME_LEN, MIN_PASSWORD_LEN, sanitizePasswordInput, sanitizeUsernameInput, validateUsername } from '$lib/db';
  import { haptic } from '$lib/haptics';
  import { isNativeApp } from '$lib/native';
  import DotNum from '$lib/ui/DotNum.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Logo from '$lib/ui/Logo.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  /** The first screen. New people land on sign-up, returning ones on sign-in. */
  const app = useApp();
  let shown = $state(false), capitals = $state(false), away = $state(false), failed = $state(0);
  let free = $state<'idle' | 'checking' | 'free' | 'taken'>('idle');
  const joining = $derived(app.authMode === 'signup'), busy = $derived(app.signingIn);
  const name = $derived(app.authUsername), problem = $derived(joining && name ? validateUsername(name) : null);
  const missing = $derived(MIN_PASSWORD_LEN - [...app.authPassword].length);
  $effect(() => {
    const wanted = name;
    free = 'idle';
    if (!joining || !wanted || validateUsername(wanted)) return;
    let current = true;
    const timer = setTimeout(() => { free = 'checking'; db.isUsernameAvailable(wanted).then((ok) => { if (current) free = ok ? 'free' : 'taken'; }, () => { if (current) free = 'idle'; }); }, 350);
    return () => { current = false; clearTimeout(timer); };
  });
  function turnTo(mode: 'signin' | 'signup') { if (app.authMode === mode) return; app.setAuthMode(mode); shown = false; }
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy || free === 'taken' && joining) return;
    if (joining) app.authConfirmPassword = app.authPassword;
    await app.handleUsernameAuth();
    await tick();
    if (app.authError) { failed++; haptic('error'); }
  }
  /** The field behind the name grows as the form fills in, and looks away from a password. */
  const warm = $derived(busy ? 1 : away && !shown ? .3 : .42 + Math.min(.22, name.length * .028) + (missing <= 0 ? .26 : 0));
  const peaks = $derived(name ? [...name.padEnd(5, name)].slice(0, 9).map((c) => .3 + (c.charCodeAt(0) % 17) / 17 * .7) : [.35, .7, .45, .95, .6]);
  const POINTS = ['Log a set with one tap', 'Know what to lift next', 'Train without a signal', 'Free, open source, no email'];
</script>
<svelte:head><title>{joining ? 'Create an account' : 'Sign in'} · Lift Tracker</title></svelte:head>
<main>
  <section class="field art" aria-label="Lift Tracker">
    {#key failed}<div class="flare" class:failed={failed > 0}><Glow {peaks} {warm} family={failed && app.authError ? 'orchid' : 'ember'} name="Lift Tracker" /></div>{/key}
    <div class="brand"><Logo size={24} /><b>Lift Tracker</b></div>
    <div class="say">{#if name}<DotNum text={`@${name}`} size={name.length > 15 ? 18 : name.length > 9 ? 24 : 34} />{:else}<p>Every set, rep and night of sleep in one place.</p>{/if}</div>
    <ul class="desk-only">{#each POINTS as point}<li><Glyph name="check" size={17} />{point}</li>{/each}</ul>
  </section>
  <section class="side">
    <h1>{joining ? 'Create your account' : 'Welcome back'}</h1>
    <div class="modes" role="tablist" aria-label="Account" style:--at={joining ? 1 : 0}>
      {#each [['signin', 'Sign in'], ['signup', 'Create account']] as const as [mode, label]}<button type="button" role="tab" disabled={busy} class:auth-mode-switch={app.authMode !== mode} aria-selected={app.authMode === mode} onclick={() => turnTo(mode)}>{label}</button>{/each}
    </div>
    <form onsubmit={submit} novalidate>
      <div><label for="username">Username</label>
        <div class="in"><i aria-hidden="true">@</i><input id="username" name="username" readonly={busy} autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" maxlength={MAX_USERNAME_LEN + 1} aria-describedby="name-help" aria-invalid={!!problem || free === 'taken'}
          value={name} oninput={(e) => { app.authUsername = e.currentTarget.value = sanitizeUsernameInput(e.currentTarget.value.replace(/^\s*@+/, '')); app.authError = null; }} /></div>
        <p class="help" id="name-help" role="status" class:bad={!!problem || free === 'taken'}>{#if problem && name.length > 2}<Glyph name="alert" size={15} />{problem}
          {:else if free === 'taken'}<Glyph name="alert" size={15} />@{name} is taken. If it is you, sign in.
          {:else if free === 'free'}<Glyph name="check" size={15} />@{name} is yours if you want it.
          {:else if free === 'checking'}Looking whether it is free
          {:else if joining}3 to 24 letters, numbers or underscores.{/if}</p></div>
      <div><label for="password">Password</label>
        <div class="in"><input id="password" name="password" class="secret" type={shown ? 'text' : 'password'} readonly={busy} autocomplete={joining ? 'new-password' : 'current-password'} autocapitalize="none" spellcheck="false" enterkeyhint="go" maxlength={MAX_PASSWORD_LEN} aria-describedby="password-help"
            value={app.authPassword} onfocus={() => away = true} onblur={() => { away = false; capitals = false; }} onkeyup={(e) => capitals = e.getModifierState?.('CapsLock') ?? false}
            oninput={(e) => { app.authPassword = e.currentTarget.value = sanitizePasswordInput(e.currentTarget.value); app.authError = null; }} />
          <button type="button" aria-label="Show password" aria-pressed={shown} onclick={() => shown = !shown}><Glyph name={shown ? 'eyeOff' : 'eye'} size={20} /></button></div>
        <p class="help" id="password-help">{#if capitals}<Glyph name="caps" size={15} />Caps Lock is on.
          {:else if joining && missing > 0}{app.authPassword ? `${missing} more to go.` : `At least ${MIN_PASSWORD_LEN} characters.`}
          {:else if joining}<Glyph name="check" size={15} />Long enough. Keep it somewhere safe: without an email it cannot be reset.{/if}</p></div>
      <Notice text={app.authError} />
      <button type="submit" class="btn solid big wide" disabled={busy || !name || app.authPassword.length < (joining ? MIN_PASSWORD_LEN : 1) || (joining && (!!problem || free === 'taken'))}>{#if busy}<i class="spin"></i>{/if}{busy ? joining ? 'Creating…' : 'Signing in…' : joining ? 'Create account' : 'Sign in'}</button>
    </form>
    {#if !isNativeApp()}<p class="else"><a class="link" href="/demo" data-sveltekit-reload>Try it without an account</a><a class="link" href="/api">API</a></p>{/if}
  </section>
</main>
<style>
  main { min-height: 100dvh; display: flex; flex-direction: column; gap: 26px; padding: calc(var(--safe-t) + 10px) 12px calc(var(--safe-b) + 24px); max-width: 540px; margin: 0 auto; }
  .art { flex: 1 1 200px; min-height: 190px; max-height: 380px; display: flex; flex-direction: column; justify-content: space-between; padding: 20px 22px; border-radius: 36px; }
  .flare { position: absolute; inset: 0; z-index: -1; border-radius: inherit; overflow: hidden; isolation: isolate; } .failed { animation: shake .45s var(--out); } @keyframes shake { 0% { transform: translateX(-14px); } 40% { transform: translateX(9px); } 75% { transform: translateX(-4px); } }
  .brand { display: flex; align-items: center; gap: 10px; } .brand b { font-weight: 560; } .say { min-height: 34px; display: flex; align-items: flex-end; } .say p { font-size: 1.7rem; line-height: 1.08; font-weight: 480; letter-spacing: -.035em; max-width: 15em; text-wrap: balance; }
  .side { padding: 0 8px; display: flex; flex-direction: column; gap: 20px; } h1 { font-size: 2rem; }
  .modes { position: relative; display: grid; grid-template-columns: 1fr 1fr; padding: 4px; border-radius: 99px; background: var(--control); } .modes::before { content: ''; position: absolute; inset: 4px calc(50%) 4px 4px; border-radius: 99px; background: #fff; transform: translateX(calc(var(--at) * 100%)); transition: transform .42s var(--spring); }
  .modes button { position: relative; min-height: 42px; text-align: center; font-weight: 540; color: var(--soft); transition: color .25s; } .modes button[aria-selected='true'] { color: #000; }
  form { display: flex; flex-direction: column; gap: 14px; } form > div { min-width: 0; } label { display: block; font-weight: 520; margin-bottom: 7px; }
  .in { position: relative; } .in input { min-height: 54px; } .in i { position: absolute; left: 17px; top: 0; line-height: 53px; font-style: normal; color: var(--faint); } .in i + input { padding-left: 37px; } .in .secret { padding-right: 56px; }
  .in button { position: absolute; inset: 0 0 0 auto; width: 54px; display: grid; place-items: center; color: var(--soft); } .in button:hover { color: #fff; }
  .help { display: flex; align-items: center; gap: 6px; min-height: 22px; padding-top: 7px; font-size: .92rem; line-height: 1.35; color: var(--soft); } .help:empty { display: none; } .bad { color: #ff9d93; }
  .spin { width: 17px; height: 17px; border-radius: 50%; border: 2px solid rgb(0 0 0 / .2); border-top-color: #000; animation: spin .8s linear infinite; } @keyframes spin { to { transform: rotate(1turn); } }
  .else { display: flex; justify-content: center; gap: 26px; }
  @media (min-width: 900px) {
    main { max-width: none; display: grid; grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr); padding: 16px; gap: 0; } .art { max-height: none; height: calc(100dvh - 32px); padding: 34px 38px; border-radius: 44px; justify-content: flex-start; gap: 24px; }
    .say { margin-top: auto; } .say p { font-size: clamp(2.6rem, 4.4vw, 4.6rem); letter-spacing: -.045em; max-width: 9.5em; } .art ul { display: flex; flex-wrap: wrap; gap: 8px 26px; } .art li { display: flex; align-items: center; gap: 8px; }
    .side { align-self: center; justify-self: center; width: min(400px, 100% - 60px); gap: 24px; } h1 { font-size: 2.7rem; }
  }
  @media (min-width: 900px) and (max-height: 620px) { .art { height: auto; } }
</style>
