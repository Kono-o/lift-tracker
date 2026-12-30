<script lang="ts">
  let { page }: { page:string } = $props();
</script>
<div class="light" data-page={page} aria-hidden="true"></div>
<style>
  .light {
    position:absolute; z-index:-1; pointer-events:none; inset:0 0 auto; height:clamp(200px,30svh,310px);
    --beam:#246bca; --base:#132265; --x:68%;
    background:
      radial-gradient(ellipse 55% 86% at var(--x) -24%, var(--beam) 4%, transparent 100%),
      radial-gradient(ellipse 87% 80% at 6% 0%,var(--base),transparent 100%),
      radial-gradient(ellipse 74% 88% at 92% -9%,#101c59,transparent 100%);
    mask-image:linear-gradient(#000 15%,transparent 98%);
  }
  [data-page=plan] { --beam:#3551d1; --base:#192152; --x:31%; }
  [data-page=progress] { --beam:#066ba1; --base:#0c2663; --x:56%; }
  [data-page=you] { --beam:#364ac7; --base:#0c3462; --x:86%; }
  .light::after { content:''; position:absolute; inset:0; background:var(--grain); opacity:.16; }
</style>
