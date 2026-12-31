import { $, main, btn, icon, esc, external, toast, dialog } from './ui.js'
import { advice } from './challenge.js'
import { parseForgeLink, forgeDestination, network, forgeList } from './forge-link.js'
import { deckStamp } from './shelf.js'

const guide = 'https://github.com/Card-Forge/forge/releases/tag/daily-snapshots'
const play = 'https://github.com/Card-Forge/forge/wiki/Network-Play'
const help = {
  local: 'This address works on the host PC only. Choose a network link in the Forge console to invite a friend.',
  vpn: 'For a private network, both devices need access to the same network. Check the address before joining.',
  lan: 'This looks like a home network address. For different households, choose your shared VPN adapter in Forge.',
  other: 'Only join someone you trust. Use a private network for HTTP connections. The join link grants access to the host.'
}

export function forgePage(mode, deck, guest, change) {
  const host = !guest, title = mode === 'commander' ? 'Commander' : 'Standard'
  main.innerHTML = `<section id="forgeSetup">
    <div class="stripe title"><div><div class="kicker">${icon('waves',16)} Automated play</div>
    <h1>Forge Web</h1></div>${btn('home','Back to play','arrow-left','link')}</div>
    <div class="forgelayout">
    <div class="panel forgeStart">
      <div class="tabs" id="roles"><button id="hosting" aria-pressed="${host}">${icon('monitor-smartphone')} Host or play solo</button>
      <button id="joining" aria-pressed="${guest}">${icon('link-2')} Join a host</button></div>
      ${host ? `<h2>Your PC runs the table</h2>
      <p>Forge handles rules, actions and bots. Keep the server window open during play.</p>
      <ol>
      <li>With Java 17 or newer, run <b>forge-launcher.jar</b> from the ${external(guide,'daily snapshot')} and install <b>Forge Web</b>. Close any running Forge session.</li>
      <li><a href="../../downloads/Tidehall-Forge-Host.zip" download>Download Tidehall Host ${icon('download',15)}</a>. Extract it and drag your Forge installation folder onto <b>Start-Tidehall.cmd</b>.</li>
      <li>In the server window choose your network, then <b>Copy link</b>. Paste it below to open your host seat.</li>
      </ol>` : `<h2>Take a seat</h2>
      <p>Ask your host for the private link from their Tidehall Host session. You only need a browser and access to their network.</p>
      <p class="hint">A plain Forge Web link works here when the host started Forge using the Tidehall kit. A normal Forge installation can still open its own link directly.</p>`}
      <form id="forgeForm" autocomplete="off">
        <label>Private ${host?'Forge Web':'table'} link
        <input id="forgeUrl" type="password" placeholder="Paste the complete link" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="512" required></label>
        <p role="status" id="forgeAddress" class="hint"></p>
        <label class="carry"><input type="checkbox" id="bring" ${deck?.main?.length ? (host ? 'checked' : '') : 'disabled'}> Bring my deck to the private table</label>
        <p class="hint">The table opens at the host address. You import the list in Forge. Only bring a deck you’re willing to share with the host.</p>
        <button class="gold" id="goForge" disabled>${icon('play')} ${host?'Open my table':'Join this table'}</button>
      </form>
    </div>
    <aside>
    <section class="panel forgeDeck">
      <div class="tabs"><button data-fmt="commander" aria-pressed="${mode==='commander'}">Commander</button><button data-fmt="standard" aria-pressed="${mode==='standard'}">Standard</button></div>
      <div class="row"><div class="cover tone${mode==='commander'?2:3}">${icon(mode==='commander'?'crown':'swords',24)}</div>
      <div><div class="kicker">${title} list</div><h3>${esc(deck?.title||'Choose a deck')}</h3><div class="hint">${deckStamp(deck,mode)}</div></div></div>
      <div class="buttons">${btn('forgePick','Browse decks','layers')}${btn('forgeImport','Import deck','upload')}</div>
      ${deck?.main?.length?`<div class="buttons">${btn('forgeReview','Review','pencil','link')}<button class="link" id="forgeCopy">Copy list</button><button id="forgeDownload" class="link">Save .dck</button></div>
      <p class="hint">${esc(advice(deck,mode))}</p>`:''}
      <p class="hint">Choose the format in Forge too. Forge checks the list and may choose different printings.</p>
    </section>
    <section class="panel netHelp"><div class="kicker">${icon('globe',16)} Across households</div>
      <h3>Use a private network</h3>
      <p>Both players need a route to the host. A home Wi-Fi address won’t work across states on its own. Use a shared VPN and choose its IPv4 address in the Forge console.</p>
      <p class="hint">Keep the link private. Set a host password in Forge. Anyone with the link and network access can connect. The launcher doesn’t change firewall or router settings.</p>
      ${external(play,'Forge network guide')} · ${external('https://github.com/bftsystems/StudioShelf/blob/main/apps/tidehall/OPEN-TABLE.md#forge-web','Setup notes')}
    </section></aside></div></section>`
  const input=$('#forgeUrl'), status=$('#forgeAddress'), go=$('#goForge')
  const initial='Use the console link with its token. Tidehall does not save it.'
  status.textContent=initial
  function check() {
    go.disabled=true
    try {
      const link=parseForgeLink(input.value)
      const type=network(link.hostname)
      status.textContent=link.origin+' — '+help[type]
      go.disabled=!host && type==='local'
      return link
    } catch(e) { status.textContent=input.value?e.message:initial }
  }
  input.oninput=check
  $('#hosting').onclick=()=>change(mode,false)
  $('#joining').onclick=()=>change(mode,true)
  for (const el of main.querySelectorAll('[data-fmt]')) el.onclick=()=>change(el.dataset.fmt,guest)
  $('#forgeForm').onsubmit=e=>{
    e.preventDefault()
    const link=check()
    if (!link||go.disabled) return
    try {
      const url=forgeDestination(link.href,host,mode,$('#bring').checked?deck:null)
      if ((!host||link.protocol==='https:') && !confirm('Open the private table on '+link.origin+'? Continue only if you trust this host.'))return
      input.value=''
      check()
      location.assign(url)
    } catch(err){status.textContent=err.message}
  }
  if ($('#forgeCopy')) {
    $('#forgeCopy').onclick=async()=>{
      try {
        const text=forgeList(deck)
        try {await navigator.clipboard.writeText(text);toast('Copied. Paste into Forge’s deck importer.')}
        catch {dialog('Copy your list','<textarea id="forgeManual" aria-label="Deck list" rows="8" readonly>'+esc(text)+'</textarea>');$('#forgeManual').select()}
      } catch(e){toast(e.message)}
    }
    $('#forgeDownload').onclick=()=>{
      try {
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([forgeList(deck)],{type:'text/plain;charset=utf-8'}))
        a.download='Tidehall-'+title+'.dck'
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
      }catch(e){toast(e.message)}
    }
  }
}
