// Palace slice page: the production entry (engine/app.js) with clearly marked FIXTURE gift data.
import { startPalace } from '../../app.js';

const gift = { him: 'Бат', her: 'Сараа', start: '2024-12-01', letter: 'FIXTURE: энэ бол туршилтын захидал. Жинхэнэ бэлэгт хосын өөрсдийн бичсэн захидал гарна.',
    frames: Array.from({ length: 12 }, (_, i) => ({ title: `FIXTURE дурсамж ${i + 1}`, date: `2025.0${(i % 9) + 1}.14`, desc: 'Туршилтын тайлбар. Жинхэнэ бэлэгт хосын өөрсдийн бичсэн үг гарна.' })),
    sculpt: [{ title: 'FIXTURE баримал 1', sub: '2024', desc: '' }, { title: 'FIXTURE баримал 2', sub: '2025', desc: '' }, { title: 'FIXTURE баримал 3', sub: '2026', desc: '' }] };
// two sample memories so the media path is exercised: a generated picture (no personal data)
function sample(i) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 384; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 512, 384); g.addColorStop(0, i ? '#f7c6a3' : '#f6c6d4'); g.addColorStop(1, i ? '#6a3d7c' : '#2d4a7c'); x.fillStyle = g; x.fillRect(0, 0, 512, 384);
    x.fillStyle = '#fff'; x.font = '34px Georgia'; x.fillText(`FIXTURE photo ${i + 1}`, 120, 200); return c.toDataURL('image/jpeg', 0.85);
}
const media = i => (i < 2 ? { type: 'image', url: sample(i) } : null);
startPalace({ gift, media });
