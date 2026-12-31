import { BUYER_CRAFT_CSS } from './buyerCraft.css';

export function injectBuyerCraftStyles(): void {
  if (document.getElementById('hlm-buyer-craft')) return;
  const style = document.createElement('style');
  style.id = 'hlm-buyer-craft';
  style.textContent = BUYER_CRAFT_CSS;
  document.head.appendChild(style);
}