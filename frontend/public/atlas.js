const $ = selector => document.querySelector(selector)
const en = new URLSearchParams(location.search).get('lang') === 'en'
const number = new Intl.NumberFormat(en ? 'en-GB' : 'de-DE').format
const colors = ['#d8edf8','#acd9f5','#77b9ee','#4295db','#226dc0','#10459a','#09245b']
const state = $('#state'), region = $('#region'), kind = $('#kind')
const year = $('#year'), area = $('#area'), map = $('#map'), result = $('#result')
const selected = en ? 'Selected' : 'Auswahl'
const message = $('#status')
if (en) {
  document.documentElement.lang = 'en'
  document.title = 'ImmoLens · Germany'
  $('h1').firstChild.textContent = 'Germany '
  $('#language').textContent = 'Deutsch'
  $('#language').href = '?lang=de'
  message.textContent = 'Loading data…'
  document.querySelectorAll('label span').forEach((el,i) => {
    el.textContent = ['Property type','Federal state','Region','Living area (m²)'][i]
  })
  Array.from(kind.options).forEach((el,i) => {
    el.textContent = ['Apartment · resale','Apartment · new','Detached one- or two-family house'][i]
  })
  $('#note').textContent = 'Regional price bands scaled by floor area. Individual properties may differ substantially.'
  $('#unit').textContent = 'Price bands · €/m²'
  year.setAttribute('aria-label','Map year')
  map.setAttribute('aria-label','Germany')
}

function format([lo,hi]) {
  if (lo === null) return '< ' + number(hi)
  if (hi === null) return '≥ ' + number(lo)
  return number(lo) + ' – < ' + number(hi)
}

async function json(url) {
  const response = await fetch(url)
  if (!response.ok) throw Error(response.status)
  return response.json()
}

function mount({regions,viewBox}) {
  const entries = Object.entries(regions).sort((a,b) => a[1].name.localeCompare(b[1].name,'de'))
  const states = [...new Set(entries.map(([,r]) => r.state))].sort()
  state.replaceChildren(...states.map(s => new Option(s,s)))
  map.setAttribute('viewBox',viewBox)
  const paths = new Map()
  for (const [id,r] of entries) {
    const path = document.createElementNS(map.namespaceURI,'path')
    path.setAttribute('d',r.path)
    path.append(document.createElementNS(map.namespaceURI,'title'))
    path.onclick = () => selectState(r.state,id)
    paths.set(id,path)
    map.append(path)
  }

  let version = 0
  async function compare() {
    const request = ++version
    result.replaceChildren()
    const active = paths.get(region.value)
    map.querySelector('.active')?.classList.remove('active')
    active.classList.add('active')
    map.append(active)
    if (!area.checkValidity()) {
      result.textContent = en ? 'Enter 0.01 to 500 m².' : 'Bitte 0,01 bis 500 m² eingeben.'
      return
    }
    const query = new URLSearchParams({kind:kind.value, area_m2:area.value})
    try {
      const data = await json('/api/v3/germany/' + region.value + '?' + query)
      if (request !== version) return
      for (const y of [year.value, year.value === '2024' ? '2023' : '2024']) {
        const row = document.createElement('p')
        row.textContent = y + ' · ' + format(data.years[y].eur_m2) + ' €/m²'
        const total = document.createElement('strong')
        total.textContent = format(data.years[y].eur) + ' €'
        row.append(total)
        result.append(row)
      }
    } catch {
      if (request === version) result.textContent = en ? 'Reference unavailable.' : 'Daten nicht verfügbar.'
    }
  }

  function selectState(name,id) {
    state.value = name
    region.replaceChildren(...entries.filter(([,r]) => r.state === name)
      .map(([key,r]) => new Option(r.name,key)))
    if (id) region.value = id
    compare()
  }

  function paint() {
    const bounds = r => r.years[year.value][kind.value]
    const classes = new Map(entries.map(([,r]) => [format(bounds(r)),bounds(r)[0] ?? 0]))
    const labels = [...classes.keys()].sort((a,b) => classes.get(a)-classes.get(b))
    const legend = $('#legend')
    legend.replaceChildren()
    for (const [i,label] of [...labels,selected].entries()) {
      const chip = document.createElement('span')
      const dot = document.createElement('i')
      dot.style.backgroundColor = colors[i] ?? '#ff992f'
      chip.append(dot,label)
      legend.append(chip)
    }
    for (const [id,r] of entries) {
      const label = format(bounds(r))
      const path = paths.get(id)
      path.setAttribute('fill',colors[labels.indexOf(label)])
      path.firstChild.textContent = r.name + ' · ' + label + ' €/m²'
    }
  }

  state.onchange = () => selectState(state.value)
  region.onchange = compare
  kind.onchange = year.onchange = () => { paint(); compare() }
  let timer
  area.oninput = () => {
    ++version
    result.replaceChildren()
    clearTimeout(timer)
    timer = setTimeout(compare,300)
  }
  paint()
  selectState('Rheinland-Pfalz','73120000')
  $('section').hidden = false
  message.hidden = true
}

json('/api/v3/germany').then(mount).catch(() => {
  message.textContent = en ? 'Cannot load map. Reload to try again.' : 'Karte nicht verfügbar. Bitte Seite neu laden.'
})
