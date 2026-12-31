const main = document.querySelector('main')
const mobile = matchMedia('(max-width: 899px)')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

function resize() {
  const width = main.clientWidth
  const desktopWidth = Math.min(1920, Math.max(1440, width * 1.33333333))
  const scale = mobile.matches ? Math.min(width / 390, 1.48) : width / desktopWidth
  main.style.setProperty('--scale', scale)
  main.style.height = (mobile.matches ? 12370 : 12582) * scale + 'px'
}
resize()
window.addEventListener('resize', resize)

const menu = document.querySelector('.menu')
const nav = document.querySelector('nav')
function toggleMenu(open) {
  nav.hidden = !open
  menu.setAttribute('aria-expanded', String(open))
}
menu.addEventListener('click', () => toggleMenu(nav.hidden))
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) toggleMenu(false)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !nav.hidden) {
    toggleMenu(false)
    menu.focus()
  }
})

// Layer IDs match the desktop and mobile frames. Distances are in Figma pixels.
const layer = id => document.querySelector('[data-node-id="' + id + '"]')
const gentle = 'linear(0, .13 6%, .37 13%, .68 23%, .88 33%, .976 44%, 1.012 56%, 1.012 66%, 1)'
const slow = 'cubic-bezier(.22,.62,.22,1)'
const transition = CSS.supports('animation-timing-function', gentle) ? gentle : slow
const translate = (x, y, angle = 0) => 'translate(' + x + 'px,' + y + 'px) rotate(' + angle + 'deg)'

function move(id, x, y, duration, delay = 1, angle = 0, easing = transition, fade = false) {
  const start = { transform: translate(x, y, angle) }
  const end = { transform: translate(0, 0) }
  if (fade) {
    start.opacity = 0
    end.opacity = 1
  }
  return layer(id).animate([start, end], { duration, delay, easing, fill: 'backwards' })
}

// Start the component timelines when their illustrations enter the viewport.
const scenes = new Map()
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue
    observer.unobserve(entry.target)
    if (!reduced.matches) scenes.get(entry.target)()
  }
}, { rootMargin: '0px 0px 120px 0px' })

function scene(id, play) {
  const element = layer(id)
  scenes.set(element, play)
  observer.observe(element)
}

function replayOnClick(element, play) {
  element.addEventListener('click', () => {
    if (!reduced.matches) play()
  })
}

const dashboard = ['12:628', '12:634', '12:660', '12:682', '12:689']
const phones = ['262:3723', '262:3724', '266:5330']
let phoneAnimations = []

function showPhones(replay = false) {
  for (const animation of phoneAnimations) animation.cancel()
  const offsets = [[40, 1075, -23], [67, 1098, -3], [40, 1075, 9]]
  phoneAnimations = phones.map((id, i) => {
    const [x, y, angle] = offsets[i]
    const below = { transform: translate(x, y, angle), opacity: 0 }
    const stacked = { transform: translate(0, 0, angle), opacity: 1 }
    const spread = { transform: translate(0, 0), opacity: 1 }
    const frames = replay
      ? [spread, { ...below, offset: .36 }, { ...below, offset: .41 }, { ...stacked, offset: .8 }, spread]
      : [below, { ...stacked, offset: .67 }, spread]
    return layer(id).animate(frames.map(frame => ({ ...frame, easing: transition })), {
      duration: replay ? 4015 : 2301, delay: replay ? 0 : 181, fill: 'backwards'
    })
  })
}
scene('12:628', () => {
  dashboard.forEach(id => move(id, 0, 840, 1250, 1, 0, slow, true))
  showPhones()
})
replayOnClick(layer('12:627'), () => showPhones(true))
replayOnClick(layer('262:3719'), () => showPhones(true))
scene('13:3631', () => move('13:3631', 0, 666, 1534, 181, 0, transition, true))
replayOnClick(layer('13:3631'), scenes.get(layer('13:3631')))

const benefits = ['12:710','12:719','12:726','12:732','13:2334','13:2343','13:2338','13:2348']
benefits.forEach((id, i) => {
  const tile = layer(id).closest('.benefit')
  scene(tile.dataset.nodeId, () => move(id, 0, i < 4 ? -120 : -72, [1278,1303,1329,1354][i % 4], 1, 0, transition, true))
})

// The expense component has a click trigger, unlike the neighboring timed scenes.
for (const [id, ids] of [['262:3760', ['262:3763','262:3775','262:3787']], ['13:2353', ['13:2354','13:2366','13:2378']]]) {
  const panel = layer(id)
  panel.tabIndex = 0
  panel.setAttribute('role', 'button')
  panel.setAttribute('aria-label', 'Card Expenses That You Control')
  function expenses() {
    panel.getAnimations({ subtree: true }).forEach(a => a.cancel())
    const desktop = id === '262:3760'
    ids.forEach((item, i) => move(item, desktop ? [554,530,494][i] : 310, 0, 1278, 0, 0, transition, true))
    if (desktop) {
      move('262:3799', 0, 360, 1278)
      move('262:3761', 842, 149, 1278, 0, 105)
      move('262:3762', 909, 120, 1278, 0, 105)
    }
  }
  replayOnClick(panel, expenses)
  panel.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      panel.click()
    }
  })
}

function sequence(trigger, tracks) {
  scene(trigger, () => tracks.forEach(track => move(...track)))
}
sequence('262:3848', [
  ['262:3849',260,0,1278,2], ['262:3868',320,0,1278,178],
  ['262:3874',380,0,1278,178], ['262:3880',0,271,1278,161]
])
sequence('13:2979', [
  ['13:2980',200,0,1278,2], ['13:3009',236,0,1278,178],
  ['13:3015',280,0,1278,178], ['13:3000',0,245,1278,161]
])
sequence('12:878', [['12:880',0,355,1730,700], ['12:921',0,355,1730,700], ['12:962',0,180,1823]])
sequence('13:3024', [['13:3025',0,270,1730,700], ['13:3066',0,270,1730,700], ['13:3107',0,145,1823]])
sequence('262:3995', [['262:3996',0,340,1533], ['262:4012',0,-332,1533], ['262:4029',0,-487,1533]])
sequence('13:2439', [['13:2440',0,230,1533], ['13:2456',0,-240,1533], ['13:2473',0,-330,1533]])
sequence('12:1021', [['12:1022',0,380,1533,160], ['12:1023',0,730,1533,160]])
sequence('13:3300', [['13:3301',0,300,1533,160], ['13:3302',0,570,1533,160]])
sequence('12:1050', [
  ['12:1051',330,0,1022,160], ['12:1056',330,0,1022,160],
  ['12:1222',107,728,1278,160,-7], ['12:1226',-5,763,1278,160,-11], ['12:1228',-74,780,1278,160,16]
])
sequence('13:3117', [
  ['13:3118',260,0,1022,160], ['13:3123',260,0,1022,160],
  ['13:3289',80,543,1278,160,-7], ['13:3293',-4,567,1278,160,-11], ['13:3295',-56,585,1278,160,16]
])
sequence('12:1233', [
  ['12:1237',0,480,1915], ['12:1244',0,840,1915], ['12:1252',0,1030,1915], ['12:1260',0,900,1915],
  ['12:1234',204,0,5989,1,0,'cubic-bezier(.26,1.35,.45,.95)']
])
sequence('13:3329', [['13:3333',0,380,1915], ['13:3340',0,665,1915], ['13:3330',-120,0,5989]])

function fan(ids) {
  ids.forEach((id, index) => {
    const [x, y, angle] = [[0,0,0],[-355,-17,-36],[-204,55,-18],[202,48,18],[355,-16,36]][index]
    const img = layer(id)
    img.animate([
      { transform: translate(x, y, angle), opacity: index ? 0 : 1 },
      { transform: translate(0, 0), opacity: 1 }
    ], { duration: 1278, easing: transition })
  })
}
scene('152:988', () => fan(['152:988','12:1272','12:1313','12:1395','12:1436']))
scene('fan-0', () => fan(['fan-0','fan-1','fan-2','fan-3','fan-4']))
sequence('262:4496', [['262:4497',0,574,1022], ['262:4499',0,401,1022], ['262:4504',-20,310,1022]])
sequence('13:2484', [['13:2485',0,430,1022], ['13:2487',0,300,1022], ['13:2492',-15,230,1022]])
sequence('386:2756', [['386:3103',0,560,2500,1,0,slow]])
sequence('13:2540', [['mobile-categories',0,560,2500,1,0,slow]])
sequence('12:1941', [['12:1943',0,250,2300], ['12:1952',0,370,2300]])
sequence('13:2778', [['13:2780',0,195,2300], ['13:2789',0,285,2300]])
sequence('12:1961', [['12:1963',460,0,2300], ['12:1964',590,0,2300], ['12:1965',830,0,2300]])
sequence('13:2798', [['13:2800',302,0,2300], ['13:2801',385,0,2300], ['13:2802',545,0,2300]])
sequence('12:1774', [
  ['12:1776',-410,-410,2300], ['12:1817',-250,-250,2300],
  ['12:1858',490,490,2300], ['12:1899',370,370,2300]
])
sequence('13:2809', [
  ['13:2813',-270,0,2300], ['13:2854',270,0,2300],
  ['13:2895',-230,0,2300], ['13:2936',230,0,2300]
])
