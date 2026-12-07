'use strict';
document.addEventListener('click', e=>{const b=e.target.closest('[data-insert]');if(!b)return;const t=document.querySelector('#body');if(!t)return;const [left,right]=b.dataset.insert.split('|');const a=t.selectionStart,z=t.selectionEnd;t.setRangeText(left+t.value.slice(a,z)+right,a,z,'select');t.focus();});
const file=document.querySelector('#avatar-file');if(file){file.addEventListener('change',()=>{const f=file.files[0],hidden=document.querySelector('#avatar-data'),status=document.querySelector('#avatar-status');hidden.value='';if(!f)return;if(f.size>131072||!['image/png','image/jpeg','image/webp'].includes(f.type)){status.textContent='Допустимы PNG, JPEG, WebP до 128 КБ.';file.value='';return;}const r=new FileReader();r.onload=()=>{hidden.value=r.result;status.textContent='Аватар готов к сохранению.';};r.readAsDataURL(f);});}

const wallpaperInput=document.querySelector('#wallpaper-file');
if(wallpaperInput){
  const form=wallpaperInput.form, hidden=document.querySelector('#wallpaper-data'),status=document.querySelector('#wallpaper-status'),button=form.querySelector('button[type=submit],button:not([type])');
  let generation=0;button.disabled=true;
  wallpaperInput.addEventListener('change',()=>{
    const version=++generation,f=wallpaperInput.files[0];hidden.value='';button.disabled=true;
    if(!f)return;
    if(f.size>2*1024*1024||!['image/png','image/jpeg','image/webp'].includes(f.type)){status.textContent='Допустимы PNG, JPEG, WebP до 2 МБ.';wallpaperInput.value='';return;}
    status.textContent='Чтение изображения…';const reader=new FileReader();
    reader.onload=()=>{if(version!==generation)return;hidden.value=String(reader.result);button.disabled=false;status.textContent='Фон готов к загрузке.';};
    reader.onerror=()=>{if(version===generation)status.textContent='Не удалось прочитать файл.';};
    reader.readAsDataURL(f);
  });
  form.addEventListener('submit',e=>{if(!hidden.value)e.preventDefault();});
}

/* Native details menus work without JavaScript; enhance dismissal. */
const accountMenus=[...document.querySelectorAll('.account-menu,.quick-login')];
document.addEventListener('pointerdown',e=>{for(const menu of accountMenus)if(menu.open&&!menu.contains(e.target))menu.open=false;});
document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const menu of accountMenus)if(menu.open){menu.open=false;menu.querySelector('summary').focus();}});
