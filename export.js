// ==UserScript==
// @name         크랙 · 과거 대화 확인
// @namespace    local.crack.history
// @version      0.4.13.1
// @description  모아봄 이전용 설정 내보내기 전용 도구
// @match        https://crack.wrtn.ai/*
// @run-at       document-idle
// @noframes
// @grant        GM_listValues
// @grant        GM_getValue
// @updateURL    none
// @downloadURL  none
// ==/UserScript==

// 기존 스크립트의 편집기에서만 사용하세요. 새로 설치하면 기존 값을 읽지 못합니다.
(() => {
  'use strict';
  const allowed=/^crackHistory\.(?:preferences\.v1|titles\.v1\.[a-f\d]{24}|cast\.v1\.[a-z\d]+\.(?:info|main|sub|[a-f\d]{24}\.guide))$/i;
  const host=document.createElement('div');
  host.style.cssText='position:fixed;right:12px;top:80px;z-index:2147483647';
  const root=host.attachShadow({mode:'closed'});
  const button=document.createElement('button');
  button.style.cssText='background:#215d55;color:white;padding:14px;border:0;border-radius:12px;cursor:pointer;max-width:85vw';
  button.textContent='모아봄 이전 파일 저장';
  root.append(button);
  document.body.append(host);
  button.onclick=()=>{
    try{
      const items=GM_listValues().filter(k=>allowed.test(k)).map(k=>[k,GM_getValue(k)]);
      if(!items.some(([k])=>k==='crackHistory.preferences.v1'))throw Error();
      const data=JSON.stringify({format:'moabom-transfer-1',items});
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
      a.download='Moabom-private.json';
      root.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      button.textContent='다운로드를 확인하세요 · 설정 '+items.length+'묶음 · 다시 저장';
    }catch{button.textContent='기존 설정을 읽지 못했습니다. 이전 스크립트의 편집기인지 확인하세요.'}
  };
})();
