<script lang="ts">
  /** A short stack of rubber plates. A different rim identifies each workout. */
  let { name }: { name:string } = $props();
  const id = $props.id();
  const tint = $derived(['#7495dd','#68b5ed','#969cea','#7db7cb'][[...name].reduce((a,c)=>a+c.charCodeAt(0),0)%4]);
</script>
<svg viewBox="0 0 192 148" aria-hidden="true">
  <defs>
    <linearGradient id={id+'edge'}>
      <stop stop-color="#121318"/><stop offset=".14" stop-color="#454954"/>
      <stop offset=".29" stop-color="#262932"/><stop offset=".81" stop-color="#0a0b0e"/><stop offset="1" stop-color="#272932"/>
    </linearGradient>
    <linearGradient id={id+'rim'}>
      <stop stop-color={tint}/><stop offset=".3" stop-color="#bce4ff"/><stop offset=".85" stop-color="#2a456e"/><stop offset="1" stop-color={tint}/>
    </linearGradient>
    <linearGradient id={id+'face'} x2=".4" y2="1">
      <stop stop-color="#535a67"/><stop offset=".42" stop-color="#30333e"/><stop offset="1" stop-color="#14171b"/>
    </linearGradient>
    <linearGradient id={id+'hub'}>
      <stop stop-color="#748599"/><stop offset=".36" stop-color="#e6edf6"/><stop offset=".62" stop-color="#676d7c"/><stop offset="1" stop-color="#bdccde"/>
    </linearGradient>
  </defs>
  <g transform="translate(96 49) rotate(-14)">
    {#each [3,2,1,0] as n}
      <g transform={'translate(0 '+n*16+')'}>
        <path d="M-79 0v11a79 36 0 0 0 158 0V0" fill={'url(#'+id+'edge)'} stroke="#08090b"/>
        <path d="M-79 6a79 36 0 0 0 158 0" fill="none" stroke={n===1?'#14161b':'url(#'+id+'rim)'} stroke-width={n===0?3:1.5}/>
        <ellipse rx="79" ry="36" fill={'url(#'+id+'face)'} stroke="#686f7b" stroke-width=".7"/>
      </g>
    {/each}
    <g transform="scale(1 .455)">
      <circle r="70" stroke="#17191e" stroke-width="3" fill="none"/>
      <circle r="67" stroke="#686d75" stroke-width="1" fill="none"/>
      <circle r="43" stroke="#121419" stroke-width="3" fill="none"/>
      <circle r="40" stroke="#646875" fill="none"/>
      {#each [0,180] as angle}
        <g transform={'rotate('+angle+')'} fill={tint}>
          {#each [-1,0,1] as i}<path transform={'translate('+i*8+' 0)'} d="M-6 -48l6-14h5l-6 14Z" />
          {/each}
        </g>
      {/each}
      <circle r="25" fill="#0f1115"/>
      <circle r="22" fill={'url(#'+id+'hub)'}/>
      <circle r="16" fill="#090b0f"/>
      <path d="M-14 7a16 16 0 0 1 28 0" stroke="#414551" stroke-width="3" fill="none"/>
    </g>
  </g>
</svg>
<style>svg { width:100%; height:100%; overflow:visible; }</style>
