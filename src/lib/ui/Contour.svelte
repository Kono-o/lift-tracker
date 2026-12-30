<script lang="ts">
  let { seed = 'Lift' }: { seed?: string } = $props();
  const tilt = $derived([...seed].reduce((n,c)=>n+c.charCodeAt(0),0)%18);
</script>
<div aria-hidden="true" style:--turn={tilt+'deg'}></div>
<style>
  div {
    position:absolute; inset:0; overflow:hidden; pointer-events:none;
    background:radial-gradient(ellipse 80% 110% at 105% 100%,#425b78,#111f30 66%,transparent);
  }
  div::before,div::after {
    content:''; position:absolute; width:150%; height:140%; border-radius:50%;
    transform:rotate(calc(-31deg + var(--turn))); transform-origin:50% 50%;
  }
  div::before {
    left:8%; top:30%;
    background:radial-gradient(ellipse at 50% 50%,#03080e 18%,#0a1829 46%,#243f65 58%,#7398bf 67%,#deefff 71%);
  }
  div::after {
    left:32%; top:45%; transform:rotate(calc(-45deg + var(--turn)));
    background:linear-gradient(177deg,#b3d8fa 0%,#446989 8%,#152e48 20%,#060e18 39%,#040608 60%);
  }
</style>
