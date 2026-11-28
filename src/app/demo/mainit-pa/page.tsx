import type { Metadata } from 'next';
import { bricolage, fraunces } from './fonts';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Mainit Pa! · Pandesal delivered warm',
  description: 'Demo landing page for the Figma-to-code QA tool.',
};

const ART = '/demo/mainit-pa';

const products = [
  {
    title: 'Pandesal',
    description: 'The classic. Crusty outside, pillowy inside, rolled in breadcrumbs.',
    price: '₱5 / pc',
    art: 'art-pandesal.svg',
    tint: styles.tintMango,
  },
  {
    title: 'Ube Cheese Pandesal',
    description: 'Purple yam dough with a melty cheese core. Yes, the viral one.',
    price: '₱18 / pc',
    art: 'art-ube-cheese.svg',
    tint: styles.tintUbe,
  },
  {
    title: 'Ensaymada',
    description: 'Buttery coil, sugar crust and a snowfall of grated queso on top.',
    price: '₱45 / pc',
    art: 'art-ensaymada.svg',
    tint: styles.tintCrumb,
  },
];

const steps = [
  { title: 'Pick your bake', body: 'Mix pandesal, ube cheese and ensaymada — any dozen you like.' },
  { title: 'Choose your time', body: 'Drop-off windows from 5:30 to 7:00 AM, Monday to Saturday.' },
  { title: 'Wake up to it', body: 'Your supot waits at the gate, still warm. Kape not included.' },
];

export default function MainitPaPage() {
  return (
    <div className={`${styles.page} ${fraunces.variable} ${bricolage.variable}`}>
      <header className={styles.nav}>
        <a href="#top" className={styles.logo} aria-label="Mainit Pa! home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${ART}/sun-mark.svg`} alt="" width={32} height={32} className={styles.sunMark} />
          <span className={styles.logoText}>Mainit Pa!</span>
        </a>
        <nav aria-label="Main" className={styles.links}>
          <a href="#menu" className={styles.link}>Menu</a>
          <a href="#how-it-works" className={styles.link}>How it works</a>
          <a href="#delivery" className={styles.link}>Delivery areas</a>
          <a href="#suki" className={styles.link}>Suki plans</a>
        </nav>
        <a href="#menu" className={`${styles.button} ${styles.buttonSmall}`}>Order na</a>
      </header>

      <main className={styles.main}>
        <section className={styles.hero} id="top" aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <p className={styles.eyebrowPill}>
              <span className={styles.dot} aria-hidden="true" />
              <span className={styles.label}>Baked at 3AM · At your door by 6</span>
            </p>
            <h1 id="hero-title" className={styles.headline}>Pandesal, still warm when it reaches your door.</h1>
            <p className={styles.subhead}>
              Hand-rolled every night in our Marikina bakehouse and dropped at your gate in a paper supot before your
              first kape. No more lining up at the panaderya in tsinelas.
            </p>
            <div className={styles.ctas}>
              <a href="#suki" className={`${styles.button} ${styles.buttonPrimary}`}>Start my suki plan</a>
              <a href="#menu" className={`${styles.button} ${styles.buttonGhost}`}>See today&apos;s bake</a>
            </div>
            <div className={styles.trust}>
              <span className={styles.trustText}>★ 4.9 from 2,300+ suki</span>
              <span className={styles.divider} aria-hidden="true" />
              <span className={styles.trustText}>Now in 9 Metro Manila cities</span>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`${ART}/hero-illustration.svg`}
            alt="A paper supot of warm pandesal stamped Mainit Pa!, with a ₱5 lang! sticker"
            width={592}
            height={540}
            className={styles.heroArt}
          />
        </section>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${ART}/banig-divider.svg`} alt="" width={1440} height={28} className={styles.banig} />

        <section className={styles.bake} id="menu" aria-labelledby="bake-title">
          <div className={styles.sectionHeader}>
            <p className={`${styles.label} ${styles.eyebrow}`}>Today&apos;s bake</p>
            <h2 id="bake-title" className={styles.h2}>Fresh out of the pugon.</h2>
            <p className={styles.lead}>Order by 9PM tonight, wake up to it tomorrow.</p>
          </div>
          <div className={styles.cards}>
            {products.map((p) => (
              <article key={p.title} className={styles.card} data-qa="product-card">
                <div className={`${styles.cardImage} ${p.tint}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${ART}/${p.art}`} alt="" width={368} height={260} className={styles.cardArt} />
                </div>
                <div className={styles.cardContent}>
                  <h3 className={styles.h3}>{p.title}</h3>
                  <p className={styles.body}>{p.description}</p>
                  <div className={styles.cardFooter}>
                    <span className={styles.price}>{p.price}</span>
                    <button type="button" className={`${styles.button} ${styles.buttonSmall}`}>Add</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className={styles.how} id="how-it-works" aria-labelledby="how-title">
          <div className={styles.sectionHeader}>
            <p className={`${styles.label} ${styles.eyebrowMango}`}>Paano?</p>
            <h2 id="how-title" className={`${styles.h2} ${styles.onUbe}`}>Three steps to a warmer umaga.</h2>
          </div>
          <ol className={styles.steps}>
            {steps.map((s, i) => (
              <li key={s.title} className={styles.step} data-qa="step">
                <span className={styles.badge} data-qa="step-badge">
                  <span className={styles.badgeNumber}>{i + 1}</span>
                </span>
                <h3 className={`${styles.h3} ${styles.onUbe}`}>{s.title}</h3>
                <p className={`${styles.body} ${styles.stepBody}`}>{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.ctaBand} id="suki" aria-labelledby="cta-title">
          <div className={styles.ctaCopy}>
            <h2 id="cta-title" className={styles.h2}>Be our suki.</h2>
            <p className={styles.ctaLead}>Your first week of pandesal is libre. Pause or cancel anytime.</p>
          </div>
          <a href="#suki" className={`${styles.button} ${styles.buttonPrimary}`}>Start my suki plan</a>
        </section>
      </main>

      <footer className={styles.footer} id="delivery">
        <p className={styles.logoText}>Mainit Pa!</p>
        <p className={styles.legal}>© 2026 Mainit Pa! Bakehouse · Marikina City · A fictional brand</p>
      </footer>
    </div>
  );
}
