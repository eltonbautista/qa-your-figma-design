import type { Metadata } from 'next';
import { bricolage, fraunces } from '../mainit-pa/fonts';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Practice · Pricing card',
  description: 'A small second demo for practising the Figma-to-code QA tool.',
};

const features = ['Delivered before 7 am', 'Pause or skip any week', 'Free ube cheese roll on Saturdays'];

export default function PricingCard() {
  return (
    <div className={`${fraunces.variable} ${bricolage.variable} ${styles.page}`}>
      <section className={styles.card} aria-label="Weekly box plan">
        <p className={styles.label}>Weekly box</p>
        <h1 className={styles.name}>Pandesal Subscription</h1>
        <p className={styles.price}>₱450 / week</p>
        <p className={styles.description}>Thirty warm pandesal at your gate every morning, Monday to Saturday.</p>
        <ul className={styles.features}>
          {features.map((f) => (
            <li key={f} className={styles.feature}>{f}</li>
          ))}
        </ul>
        <button type="button" className={styles.button}>Subscribe</button>
      </section>
    </div>
  );
}
