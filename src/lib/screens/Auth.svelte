<script lang="ts">
  import { tick } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { db, MAX_PASSWORD_LEN, MAX_USERNAME_LEN, MIN_PASSWORD_LEN, sanitizePasswordInput, sanitizeUsernameInput, validateUsername } from '$lib/db';
  import { haptic } from '$lib/haptics';
  import { isNativeApp } from '$lib/native';
  import Athlete from '$lib/ui/Athlete.svelte';
  import { canShine } from '$lib/ui/alive';
  import Glow, { person, within } from '$lib/ui/Glow.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Logo from '$lib/ui/Logo.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  /** The first screen. New people land on sign-up, returning ones on sign-in. */
  const app = useApp();
  let shown = $state(false), capitals = $state(false), away = $state(false), failed = $state(0);
  let free = $state<'idle' | 'checking' | 'free' | 'taken'>('idle');
  /** Whoever presses the bar is made of heat, and warms up as the form fills. */
  let art = $state<HTMLElement>(); const lit = canShine(), figure = person('press', (field) => within(art)(field), [.5, 0], true);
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
  const warm = $derived(busy ? 1 : away && !shown ? .45 : .62 + Math.min(.16, name.length * .02) + (missing <= 0 ? .2 : 0));
</script>
<svelte:head><title>{joining ? 'Create an account' : 'Sign in'} · Lift Tracker</title></svelte:head>
<main>
  <section class="field art lively" aria-label="Lift Tracker" bind:this={art}>
    {#key failed}<div class="flare" class:failed={failed > 0}><Glow live {warm} {figure} family={failed && app.authError ? 'orchid' : 'ember'} /></div>{/key}
    <div class="brand"><Logo size={24} /><b>Lift Tracker</b></div>
    {#if !lit}<Athlete who="press" />{/if}<div class="say" class:long={name.length > 9} class:longer={name.length > 15}>{#if name}<p>@{name}</p>{:else}<p>{#each ['Lift,', 'log,', 'repeat.'] as word, i}<span class="comes" style:--i={i * 2 + 2}>{word} </span>{/each}</p>{/if}</div>
  </section>
  <section class="side">
    <div class="words modes" role="tablist" aria-label="Account">
      {#each [['signin', 'Sign in'], ['signup', 'Create account']] as const as [mode, label]}<button type="button" role="tab" disabled={busy} class:auth-mode-switch={app.authMode !== mode} aria-selected={app.authMode === mode} onclick={() => turnTo(mode)}>{label}</button>{/each}
    </div>
    <h1>{joining ? 'Create your account' : 'Welcome back'}</h1>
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
    {#if !isNativeApp()}<p class="else"><a class="link" href="/demo" data-sveltekit-reload>Try it without an account</a><a class="link" href="https://github.com/Kono-o/lift-tracker/releases/latest" rel="noopener">Android app</a><a class="link" href="/api">API</a></p>{/if}
  </section>
</main>
<style>
  .art :global(.athlete) { object-fit: cover; }
  main { min-height: 100dvh; display: flex; flex-direction: column; gap: 4px; padding: 0 0 calc(var(--safe-b) + 24px); max-width: 540px; margin: 0 auto; }
  .art { flex: 1 1 200px; min-height: 210px; max-height: 520px; display: flex; flex-direction: column; justify-content: space-between; padding: calc(var(--safe-t) + 16px) 28px 24px; border-radius: 0 0 38px 38px; --at: 40% 12%; }
  .flare { position: absolute; inset: 0; z-index: -1; border-radius: inherit; overflow: hidden; isolation: isolate; } .failed { animation: shake .45s var(--out); } @keyframes shake { 0% { transform: translateX(-14px); } 40% { transform: translateX(9px); } 75% { transform: translateX(-4px); } }
  .brand { display: flex; align-items: center; gap: 10px; } .brand b { font-weight: 560; } .brand, .say { position: relative; z-index: 1; } .say p { font-size: clamp(2.6rem, 14.6vw, 4.4rem); font-stretch: 125%; line-height: .9; font-weight: 420; letter-spacing: -.05em; margin-left: -.04em; overflow-wrap: anywhere; } .say span { display: block; } .long p { font-size: 2.1rem; letter-spacing: -.035em; } .longer p { font-size: 1.45rem; }
  .side { padding: 0 28px; display: flex; flex-direction: column; gap: 14px; } h1 { font-size: 1.58rem; font-stretch: 125%; }
  /* The switch above it already says what this is, and a phone has no room to say it twice. */
  @media (max-width: 899.98px) { h1 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
  .modes { padding: 0; }
  form { display: flex; flex-direction: column; gap: 14px; } form > div { min-width: 0; } label { display: block; font-weight: 520; margin-bottom: 7px; }
  .in { position: relative; } .in input { min-height: 54px; } .in i { position: absolute; left: 17px; top: 0; line-height: 53px; font-style: normal; color: var(--faint); } .in i + input { padding-left: 37px; } .in .secret { padding-right: 56px; }
  .in button { position: absolute; inset: 0 0 0 auto; width: 54px; display: grid; place-items: center; color: var(--soft); } .in button:hover { color: #fff; }
  .help { display: flex; align-items: center; gap: 6px; min-height: 22px; padding-top: 7px; font-size: .92rem; line-height: 1.35; color: var(--soft); } .help:empty { display: none; } .bad { color: #ff9d93; }
  .spin { width: 17px; height: 17px; border-radius: 50%; border: 2px solid rgb(0 0 0 / .2); border-top-color: #000; animation: spin .8s linear infinite; } @keyframes spin { to { transform: rotate(1turn); } }
  .else { display: flex; justify-content: center; gap: 26px; }
  @media (min-width: 900px) {
    main { max-width: none; display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); padding: 16px; gap: 0; } .art { max-height: none; height: calc(100dvh - 32px); padding: 30px 38px 34px; border-radius: 38px; justify-content: flex-start; gap: 18px; }
    .say { margin-top: auto; } .say p { font-size: clamp(5rem, 9vw, 9.4rem); } .long p { font-size: 3.6rem; } .longer p { font-size: 2.4rem; }
    .side { align-self: center; justify-self: center; width: min(400px, 100% - 60px); gap: 16px; padding: 0; } h1 { font-size: 2.16rem; font-stretch: 125%; } .modes > :first-child { margin-left: 0; }
  }
  @media (min-width: 900px) and (max-height: 620px) { .art { height: auto; } }
</style>
