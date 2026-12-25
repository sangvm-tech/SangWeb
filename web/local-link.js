document.addEventListener(
  'click',
  async (e) => {
    if (e.target.closest('a[href^="/signout-with-chatgpt"]')) {
      e.preventDefault()
      const r = await fetch('/logout', { method: 'POST', headers: { 'X-Sang': '1' } })
      if (r.ok || r.status === 401) location.replace('/login')
    }
  },
  true,
)
