/**
 * Pictures to share: a card in the look of the app (a dark board green, the
 * logo, a big moment and its figures), drawn on a canvas and handed to the
 * share menu of the phone, or saved as a PNG where there is none. The same
 * colours in every theme, so a shared card always looks like Legmate.
 *
 * card: { eyebrow, title, subtitle, hero: { value, label, detail, up }, figures: [{ value, label }], footer,
 *         avatar: { image, initials, square }, tag, people: [{ label, name, detail, image, initials }],
 *         facts: [{ label, value }] }
 * avatar: a round picture beside the title; tag: a short line in a pill under
 * the subtitle (the level over the year); hero.detail: a line under the hero's
 * label, green (up: true) or red (up: false); people: up to three players in
 * a row of tiles at the bottom (a rival, a nemesis), which makes the card a
 * little tighter to hold them. facts: up to four highlights in two rows of
 * tiles over the people, which makes the card tall (1080 × 1920, the size of a
 * story) with up to nine figures.
 */

import { LOGO } from './logo';

const WIDTH = 1080;
const HEIGHT = 1350;
const TALL_HEIGHT = 1920;
const COLORS = { background: '#191c1b', glow: '#2b4a3c', text: '#f4f1ea', subtle: '#b9b4a8', faint: '#7f7a70', green: '#7ecca5', red: '#ef8b80', gold: '#ffc94d', tile: 'rgba(255, 255, 255, 0.06)', circle: '#343a37' };
const FONT = '"Exo 2", "Segoe UI", sans-serif';

// a picture of the app (a player's, a club's) from this address, also one kept with a full
// address of another host or port (older pictures): a picture from elsewhere may not be drawn
const ownImage = (src) => {
    try {
        const url = new URL(src, window.location.origin);
        return url.pathname.startsWith('/api/images/') ? `${url.pathname}${url.search}` : src;
    } catch {
        return src;
    }
};

const loadImage = (raw) => new Promise((resolve) => {
    if (!raw) return resolve(null);
    const src = ownImage(raw);
    const image = new Image();
    // a picture from elsewhere only if it may be drawn (else it would spoil the canvas)
    if (/^https?:/.test(src)) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
});

// a line no wider than the card: shortened with an ellipsis
const fit = (context, text, width) => {
    let line = String(text ?? '');
    if (context.measureText(line).width <= width) return line;
    while (line.length > 1 && context.measureText(`${line}…`).width > width) line = line.slice(0, -1);
    return `${line}…`;
};

// the largest font (from size down to min) at which the text fits the width; shortened only below that
const fitFont = (context, text, width, { weight, size, min }) => {
    for (let at = size; at >= min; at -= 2) {
        context.font = `${weight} ${at}px ${FONT}`;
        if (context.measureText(String(text ?? '')).width <= width) return String(text ?? '');
    }
    return fit(context, text, width);
};

const roundedRect = (context, x, y, width, height, radius) => {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
};

// a player's round picture, filling the circle, or the initials on a grey one; a dark shadow under it;
// square: a club's logo, in a square with round corners, whole (not cut to fill it)
const drawAvatar = async (context, { image, initials, square = false } = {}, cx, cy, radius) => {
    const outline = () => {
        context.beginPath();
        if (square) roundedRect(context, cx - radius, cy - radius, radius * 2, radius * 2, radius * 0.22);
        else context.arc(cx, cy, radius, 0, Math.PI * 2);
    };
    const picture = await loadImage(image);
    context.save();
    context.shadowColor = 'rgba(0, 0, 0, 0.6)';
    context.shadowBlur = radius * 0.35;
    context.shadowOffsetY = radius * 0.1;
    outline();
    context.fillStyle = square && picture ? '#ffffff' : COLORS.circle;
    context.fill();
    context.restore();
    context.save();
    outline();
    context.clip();
    if (picture && square) {
        // the whole logo, as large as it fits with a little room
        const scale = Math.min((radius * 1.7) / picture.width, (radius * 1.7) / picture.height);
        context.drawImage(picture, cx - picture.width * scale / 2, cy - picture.height * scale / 2, picture.width * scale, picture.height * scale);
    } else if (picture) {
        const side = Math.min(picture.width, picture.height);
        context.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, cx - radius, cy - radius, radius * 2, radius * 2);
    } else {
        context.fillStyle = COLORS.text;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.font = `600 ${Math.round(radius * 0.8)}px ${FONT}`;
        context.fillText(String(initials ?? '').slice(0, 2).toUpperCase(), cx, cy + radius * 0.04);
    }
    context.restore();
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
};

/**
 * The card as a canvas. gold: the hero in gold (a win, a record) instead of green.
 */
export const drawShareCard = async (card, { gold = false } = {}) => {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    // tall with highlights: the size of a story, room for nine figures
    const facts = (card.facts ?? []).filter(Boolean).slice(0, 4);
    const tall = facts.length > 0;
    const height = tall ? TALL_HEIGHT : HEIGHT;
    canvas.height = height;
    const context = canvas.getContext('2d');
    // the font of the app, once it is there
    try {
        await Promise.all(['400', '600', '800'].map(weight => document.fonts.load(`${weight} 48px "Exo 2"`)));
    } catch {
        // the fallback font then
    }

    // the background: dark, with a glow of board green from the top
    context.fillStyle = COLORS.background;
    context.fillRect(0, 0, WIDTH, height);
    const glow = context.createRadialGradient(WIDTH / 2, 0, 50, WIDTH / 2, 0, height);
    glow.addColorStop(0, COLORS.glow);
    glow.addColorStop(1, 'rgba(25, 28, 27, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, WIDTH, height);

    // the logo and the name of the app
    const logo = await loadImage(LOGO);
    if (logo) context.drawImage(logo, 80, 72, 76, 76);
    context.fillStyle = COLORS.text;
    context.font = `700 44px ${FONT}`;
    context.textBaseline = 'middle';
    context.fillText('Legmate', logo ? 176 : 80, 111);

    // what it is about; with people at the bottom everything a little higher and tighter
    const accent = gold ? COLORS.gold : COLORS.green;
    const people = (card.people ?? []).filter(Boolean).slice(0, 3);
    const tight = people.length > 0 && !tall;
    const textWidth = WIDTH - 160 - (card.avatar ? 210 : 0);
    if (card.avatar) await drawAvatar(context, card.avatar, WIDTH - 80 - 90, tight ? 300 : 320, 90);
    let y = tight ? 250 : 270;
    context.textBaseline = 'alphabetic';
    if (card.eyebrow) {
        context.fillStyle = accent;
        context.font = `700 36px ${FONT}`;
        context.fillText(fit(context, card.eyebrow.toUpperCase(), textWidth), 80, y);
        y += 84;
    }
    context.fillStyle = COLORS.text;
    context.fillText(fitFont(context, card.title, textWidth, { weight: 800, size: 76, min: 44 }), 80, y);
    y += 62;
    if (card.subtitle) {
        // a long line a size smaller before it is shortened
        context.fillStyle = COLORS.subtle;
        context.fillText(fitFont(context, card.subtitle, textWidth, { weight: 400, size: 38, min: 26 }), 80, y);
    }
    // the tag: a pill with a thin line in the accent
    if (card.tag) {
        context.font = `600 30px ${FONT}`;
        const words = fit(context, card.tag, textWidth - 48);
        const width = context.measureText(words).width + 48;
        context.strokeStyle = accent;
        context.lineWidth = 2;
        roundedRect(context, 80, y + 30, width, 54, 27);
        context.stroke();
        context.fillStyle = accent;
        context.fillText(words, 104, y + 68);
    }

    // the big moment
    if (card.hero) {
        const base = tall ? 770 : tight ? 665 : 680;
        context.textAlign = 'center';
        context.fillStyle = accent;
        context.fillText(fitFont(context, card.hero.value, WIDTH - 160, { weight: 800, size: tight ? 200 : 230, min: 110 }), WIDTH / 2, base);
        context.fillStyle = COLORS.subtle;
        context.font = `600 42px ${FONT}`;
        context.fillText(fit(context, card.hero.label, WIDTH - 160), WIDTH / 2, base + 64);
        if (card.hero.detail) {
            context.fillStyle = card.hero.up === false ? COLORS.red : card.hero.up === true ? COLORS.green : COLORS.faint;
            context.font = `600 32px ${FONT}`;
            context.fillText(fit(context, card.hero.detail, WIDTH - 160), WIDTH / 2, base + 112);
        }
        context.textAlign = 'left';
    }

    // the figures, up to six in two rows of tiles (nine in three on a tall card)
    const figures = (card.figures ?? []).slice(0, tall ? 9 : 6);
    const columns = figures.length > 4 ? 3 : Math.max(1, Math.min(figures.length, 2));
    const gap = 24;
    const tileWidth = (WIDTH - 160 - gap * (columns - 1)) / columns;
    const compact = tight || tall;
    const tileHeight = tall ? 150 : tight ? 140 : 170;
    const tilesTop = tall ? 920 : tight ? 815 : 830;
    const rowGap = compact ? 18 : gap;
    figures.forEach((figure, index) => {
        const x = 80 + (index % columns) * (tileWidth + gap);
        const top = tilesTop + Math.floor(index / columns) * (tileHeight + rowGap);
        context.fillStyle = COLORS.tile;
        roundedRect(context, x, top, tileWidth, tileHeight, 22);
        context.fill();
        context.fillStyle = COLORS.text;
        context.fillText(fitFont(context, figure.value, tileWidth - 48, { weight: 800, size: compact ? 56 : 64, min: 30 }), x + 24, top + (compact ? 76 : 88));
        context.fillStyle = COLORS.subtle;
        context.fillText(fitFont(context, figure.label, tileWidth - 48, { weight: 400, size: compact ? 28 : 30, min: 20 }), x + 24, top + (compact ? 120 : 136));
    });

    let cursor = tilesTop + Math.ceil(figures.length / columns) * (tileHeight + rowGap) + 6;

    // the highlights: two in a row, the label small over its value
    if (tall) {
        const width = (WIDTH - 160 - gap) / 2;
        facts.forEach((fact, index) => {
            const x = 80 + (index % 2) * (width + gap);
            const top = cursor + Math.floor(index / 2) * (112 + rowGap);
            context.fillStyle = COLORS.tile;
            roundedRect(context, x, top, width, 112, 22);
            context.fill();
            context.fillStyle = COLORS.faint;
            context.fillText(fitFont(context, fact.label, width - 48, { weight: 600, size: 24, min: 18 }), x + 24, top + 42);
            context.fillStyle = COLORS.text;
            context.fillText(fitFont(context, fact.value, width - 48, { weight: 700, size: 38, min: 24 }), x + 24, top + 88);
        });
        cursor += Math.ceil(facts.length / 2) * (112 + rowGap) + 6;
    }

    // the people: a tile each, the picture at the left, the name over what they were
    if (people.length && (tight || tall)) {
        const top = cursor;
        const width = (WIDTH - 160 - gap * (people.length - 1)) / people.length;
        for (const [index, person] of people.entries()) {
            const x = 80 + index * (width + gap);
            context.fillStyle = COLORS.tile;
            roundedRect(context, x, top, width, 124, 22);
            context.fill();
            await drawAvatar(context, person, x + 60, top + 62, 40);
            // what they were small over the name, their figure under it
            context.fillStyle = COLORS.faint;
            context.fillText(fitFont(context, person.label, width - 132, { weight: 600, size: 22, min: 18 }), x + 114, top + 38);
            context.fillStyle = COLORS.text;
            context.fillText(fitFont(context, person.name, width - 132, { weight: 700, size: 32, min: 22 }), x + 114, top + 76);
            if (person.detail) {
                context.fillStyle = COLORS.subtle;
                context.fillText(fitFont(context, person.detail, width - 132, { weight: 600, size: 24, min: 18 }), x + 114, top + 108);
            }
        }
    }

    // where it comes from
    context.fillStyle = COLORS.faint;
    context.font = `400 30px ${FONT}`;
    context.fillText(fit(context, card.footer ?? window.location.host, WIDTH - 160), 80, height - (tight || tall ? 48 : 70));
    return canvas;
};

/**
 * Shares the card: the share menu of the phone with the picture, or the
 * picture saved. → 'shared' | 'saved' | 'cancelled'
 */
export const shareCard = async (card, { filename = 'legmate.png', text = '', gold = false } = {}) => {
    const canvas = await drawShareCard(card, { gold });
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], text });
            return 'shared';
        } catch (error) {
            if (error?.name === 'AbortError') return 'cancelled';
        }
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return 'saved';
};
