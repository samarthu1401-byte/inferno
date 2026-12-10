import { useState } from 'react'
import './App.css'

const tickets = [{ name: 'General Access', price: 1399, note: 'Dance floor access · welcome drink' }, { name: 'VIP Experience', price: 1899, note: 'Priority entry · premium bar access' }]

export default function App() {
  const [selected, setSelected] = useState(0)
  return <main>
    <header className="nav shell"><a className="wordmark" href="#top">NEW YEAR <span>INFERNO</span></a><nav><a href="#story">The night</a><a href="#tickets">Tickets</a><a href="#info">Good to know</a></nav></header>
    <section id="top" className="hero shell"><p className="eyebrow">SETTING UP THE NIGHT · 31 DECEMBER 2026</p><h1>Shine.<br /><em>Dance.</em><br />Enjoy.</h1><p className="hero-copy">One stage, one crowd, one countdown.<br />Let’s make the first chat of the new year louder than all of last.</p><a className="button" href="#tickets">Get your ticket <span>↗</span></a><div className="hero-orb"><div className="orb-grid" /><strong>2026</strong><small>THE MIRROR ROOM · BENGALURU</small></div></section>
    <section id="story" className="story shell"><p className="eyebrow">FOR THE LOVE OF LIVE MUSIC</p><h2>A good drink.<br /><em>Together.</em></h2><p>From sing-alongs to live piano, NEW YEAR INFERNO is a night built around the people who make it unforgettable.</p></section>
    <section id="tickets" className="tickets shell"><div><p className="eyebrow">TICKETS · NEW YEAR’S EVE 2026</p><h2>The night<br /><em>is yours.</em></h2><p className="muted">31 December 2026 · 7:00 PM onwards<br />The Mirror Room, Bengaluru · 25+</p></div><div className="ticket-card"><p className="eyebrow">CHOOSE YOUR EXPERIENCE</p>{tickets.map((t, i) => <button key={t.name} className={selected === i ? 'ticket selected' : 'ticket'} onClick={() => setSelected(i)}><span><b>{t.name}</b><small>{t.note}</small></span><strong>₹{t.price.toLocaleString('en-IN')}</strong></button>)}<button className="button full" onClick={() => alert('Razorpay checkout will be connected next.')}>Continue to payment <span>↗</span></button><small className="secure">Secure checkout · Razorpay · Instant PDF ticket</small></div></section>
    <section id="info" className="info shell"><div><p className="eyebrow">GOOD TO KNOW</p><h2>Save this<br /><em>Friday.</em></h2></div><div className="details"><div><small>OUR HOME BASE</small><p>The Mirror Room, Indiranagar, Bengaluru</p></div><div><small>THE NIGHT</small><p>Live piano · Sing-alongs · 25+</p></div><div><small>YOUR TICKET</small><p>Delivered by email as a premium PDF with a unique ticket number and QR code.</p></div></div></section>
    <footer className="footer shell"><span>NEW YEAR INFERNO</span><span>SHINE · DANCE · ENJOY</span><a href="mailto:hello@inferno.events">hello@inferno.events</a></footer>
  </main>
}
