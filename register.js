if('serviceWorker' in navigator && /https?:/.test(location.protocol)) {
 const root=new URL('.',document.currentScript.src)
 navigator.serviceWorker.register(new URL('sw.js',root),{scope:root.pathname}).catch(()=>{})
}
