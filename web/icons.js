const paths={
meeting:'M3 3h18v11H3zM7 20l5-6 5 6M7 10l3-3 3 3 4-4',
board:'M3 4h18v15H3zM7 8h3v3H7zM14 8h3m-3 4h3m-10 3h6',
share:'M12 15V2m-4 4 4-4 4 4M7 10H4v11h16V10h-3',
cup:'M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6ZM17 10h2a3 3 0 0 1 0 6h-2M7 3v3m4-3v3m4-3v3',
sofa:'M5 11V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4M5 18v2m14-2v2M4 10a2 2 0 0 1 2 2v2h12v-2a2 2 0 1 1 4 0v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Z',
chat:'M20 11a8 8 0 0 1-8 8 9 9 0 0 1-3.6-.8L3 20l1.75-5A8.5 8.5 0 1 1 20 11ZM8 11h.1m3.9 0h.1m3.9 0h.1',
clip:'m20 11-8.5 8.5a5.4 5.4 0 0 1-7.6-7.6L13 3a3.5 3.5 0 0 1 5 5l-9 9a1.7 1.7 0 0 1-2.4-2.4L15 6',
desk:'M3 13h18M5 13v8m14-8v8M6 3h12v7H6zM12 10v3',
walk:'M14 5a1.6 1.6 0 1 1 0-3.2A1.6 1.6 0 1 1 14 5ZM5 12l2-3 5-2 3 4 4 1M12 7l-2 7 5 3 1 5m-6-8-2 5-4 2',
locate:'M19.5 12a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM12 2v3m0 14v3M2 12h3m14 0h3M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
sky_dawn:'M2 16h20M5 20h14M7 16a5 5 0 0 1 10 0M3 9l2 1M19 10l2-1M12 8V2m-3 3 3-3 3 3',
sky_fog:'M5 6h12M2 10h15m2 0h2M6 14h16M3 18h12m3 0h2',
sky_storm:'M7 15a4 4 0 0 1-1-7.8 6.1 6.1 0 0 1 11.5.4A3.8 3.8 0 0 1 18 15M13 11l-4 6h5l-3 5',
sky_auto:'M21 5v5h-5M3 19v-5h5M4 9a8.5 8.5 0 0 1 16.5.5M20 15a8.5 8.5 0 0 1-16.5-.5',
sky_sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
sky_cloud:'M7 19a5 5 0 0 1-1-9.9 6.5 6.5 0 0 1 12.7 1.6A4.2 4.2 0 0 1 18 19H7Z',
sky_rain:'M6 15a4 4 0 0 1-1-7.8 6.4 6.4 0 0 1 12.4.2A3.9 3.9 0 0 1 18 15H6ZM8 18l-1 2m6-2-2 4m7-4-1 2',
sky_sunset:'M2 16h20M5 20h14M7 16a5 5 0 0 1 10 0M3 9l2 1M19 10l2-1M12 8V2m-3 3 3 3 3-3',
sky_night:'M21 14A9 9 0 1 1 10 3a9 9 0 0 0 11 11ZM17 3v5m-2.5-2.5h5',
sky_snow:'M12 2v20M9 4l3 3 3-3M9 20l3-3 3 3M3 7l18 10M3 17 21 7M3 11l4-2-1-4m12 14-1-4 4-2M6 19l1-4-4-2m15-8-1 4 4 2',
sky_off:'M5.6 5.6A9 9 0 1 0 18.4 18.4 9 9 0 1 0 5.6 5.6Zm0 0 12.8 12.8',
pause:'M8.5 5v14h-2V5zM15.5 5v14h2V5z',play:'M6 4v16l13-8z',
office:'M3 21h18M5 21V4h10v17M15 10h5v11M8 8h.5M11 8h.5M8 12h.5M11 12h.5M9 21v-5h2v5',
folder:'M2 7V5a1 1 0 0 1 1-1h6l3 3h9a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7ZM2 10h20',
report:'M5 3h10l4 4v14H5z M14 3v6h5M8 12h8M8 16h6',
movie:'M3 9h18v11H3zM3 9 2 5l18-4 1 4zM7 4l3 3m3-4 3 3M9 9l-3 4m9-4-3 4m9-4-3 4M3 13h18',
send:'M21 3 3 10l8 3 3 8zM11 13 21 3',
users:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M8.5 3a4 4 0 1 0 .01 8 4 4 0 0 0-.01-8M16 3a4 4 0 0 1 0 8M18 14a5 5 0 0 1 4 5v2',
arrow:'M5 12h14m-6-6 6 6-6 6',right:'m9 6 6 6-6 6',left:'m15 6-6 6 6 6',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
expand:'M3 9V3h6M15 3h6v6m0 6v6h-6M9 21H3v-6',close:'M6 6l12 12M6 18 18 6',rotate:'M3 11a9 9 0 1 1 2 7M3 4v7h7',
home:'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9',spark:'M10 3q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9Zm9-2v6m-3-3h6m-3 13v5m-2.5-2.5h5',
edit:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',link:'M14 4h6v6M20 4 9 15M10 5H4v15h15v-6',
box:'M3 7 12 2l9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
camera:'M2 7h4l2-3h8l2 3h4v13H2zM12 10a3.5 3.5 0 1 0 .01 7 3.5 3.5 0 1 0-.01-7',
pen:'m3 21 3-14 9-4 6 6-4 9zM3 21l8-8m0-2a1 1 0 1 0 .1 0',
check:'m4 12 5 5L20 6',down:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',clock:'M12 3a9 9 0 1 0 .1 0M12 7v5l4 2'
}
function icon(k,w=18){return `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`}
const palette=['#7153e8','#f18737','#188dc9','#d75892','#3575bd','#21a189','#a56de8','#e57443','#d98126','#4971c2','#24936a','#8862d9']
function avatar(n,size=44){
 const i=Number(n),color=palette[(typeof officeLayout==="undefined"?Math.floor(i/3):officeLayout.home(i))%12],hair=['#28243e','#613628','#263352','#994731','#412632','#29243a','#463342','#693423','#242438'][i%9],long=i%3===1||i===3
 return `<svg width="${size}" height="${size}" viewBox="0 0 54 54" aria-hidden="true"><clipPath id="circle${i}"><circle cx="27" cy="27" r="27"/></clipPath><g clip-path="url(#circle${i})"><rect width="54" height="54" fill="${color}26"/><rect x="11" y="7" width="32" height="${long?39:24}" rx="15" fill="${hair}"/><ellipse cx="27" cy="55" rx="19" ry="15" fill="${color}"/><path d="M21 39 27 53 33 39" fill="white"/><rect x="23" y="33" width="8" height="11" rx="4" fill="#eaa575"/><rect x="10" y="23" width="34" height="9" rx="5" fill="#f6b98b"/><rect x="14" y="11" width="26" height="29" rx="12" fill="#ffd1a3"/><path d="M13 24Q7 9 24 6T42 25Q36 22 33 15Q22 22 13 21Z" fill="${hair}"/><path d="M21 25v2m12-2v2" stroke="#312637" stroke-width="2.5" stroke-linecap="round"/><path d="M24 32q3 3 6 0" fill="none" stroke="#8e5137" stroke-width="1.4"/>${i%4===0?'<g stroke="#302941" stroke-width="1.5" fill="none"><rect x="15" y="22" width="10" height="8" rx="3"/><rect x="29" y="22" width="10" height="8" rx="3"/><path d="M25 25h4"/></g>':''}</g></svg>`
}
