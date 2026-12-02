import { useEffect, useRef, useState } from 'react'

type HCaptcha = {
 render(node: HTMLElement, options: Record<string,unknown>): string
 remove(id: string): void
}
declare global { interface Window { hcaptcha?: HCaptcha } }
let carga:Promise<void>|null=null
function cargar() {
 if(window.hcaptcha)return Promise.resolve()
 return carga ??= new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src='https://js.hcaptcha.com/1/api.js?render=explicit';script.async=true;script.defer=true
  script.onload=()=>resolve();script.onerror=()=>reject(new Error('captcha'))
  document.head.appendChild(script)
 })
}
export function Captcha({onToken}:{onToken:(token:string)=>void}) {
 const nodo=useRef<HTMLDivElement>(null)
 const [error,setError]=useState('')
 const sitekey=import.meta.env.VITE_CAPTCHA_SITE_KEY as string|undefined
 useEffect(()=>{
  let vigente=true;let id:string|undefined
  onToken('')
  if(!sitekey)return
  void cargar().then(()=>{
   if(!vigente || !nodo.current || !window.hcaptcha)return
   id=window.hcaptcha.render(nodo.current,{
    sitekey,callback:(token:string)=>{if(vigente)onToken(token)},
    'expired-callback':()=>onToken(''),'error-callback':()=>{onToken('');setError('No se pudo verificar. Recarga e intenta de nuevo.')},
   })
  }).catch(()=>{if(vigente)setError('No se pudo cargar la verificación. Revisa tu conexión.')})
  return ()=>{vigente=false;if(id)window.hcaptcha?.remove(id)}
 },[sitekey,onToken])
 return <div><div ref={nodo}/>{!sitekey?<p role="alert">El registro y acceso requieren configurar la verificación antiabuso. Contacta al equipo de Ágora.</p>:error?<p role="alert">{error}</p>:null}</div>
}
