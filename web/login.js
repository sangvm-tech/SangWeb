const form = document.querySelector('form')
form.onsubmit = async (e) => {
  e.preventDefault()
  try {
    const r = await fetch('/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sang': '1' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    })
    if (r.ok) location.replace('/')
    else form.querySelector('output').textContent = (await r.json()).error
  } catch {
    form.querySelector('output').textContent = 'Chưa kết nối được máy chủ'
  }
}
