import { useId } from 'react';

/**
 * The coach's portrait, drawn in the style of the bot's face (training/bot.face.jsx):
 * a coach in the app's green with a cap and a whistle on a cord. mood:
 * idle   blinks now and then;
 * happy  smiling eyes and a big smile (what the coach asked for is working).
 * The blinking stands still with reduced motion.
 */
const CoachFace = ({ mood = 'idle', className = '' }) => {
    // gradients of their own for each face on the page
    const id = useId().replace(/:/g, '');
    const happy = mood === 'happy';
    return (
        <svg viewBox="0 0 128 128" className={`coach-face is-${mood} ${className}`} aria-hidden="true">
            <defs>
                <radialGradient id={`${id}-bg`} cx="50%" cy="38%" r="70%">
                    <stop offset="0" stopColor="#3b5a4b" />
                    <stop offset="1" stopColor="#1c2a23" />
                </radialGradient>
                <linearGradient id={`${id}-skin`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#f0c9a6" />
                    <stop offset="1" stopColor="#d9a77f" />
                </linearGradient>
                <linearGradient id={`${id}-cap`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#8fd8b2" />
                    <stop offset="1" stopColor="#4f9f78" />
                </linearGradient>
                <linearGradient id={`${id}-jacket`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#5fae86" />
                    <stop offset="1" stopColor="#3a7d5d" />
                </linearGradient>
                <linearGradient id={`${id}-metal`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#f2f5f7" />
                    <stop offset="1" stopColor="#9aa5b1" />
                </linearGradient>
            </defs>
            <rect width="128" height="128" fill={`url(#${id}-bg)`} />

            {/* the track jacket with its collar, the white stripes down the front */}
            <path d="M18 128 Q20 104 46 99 L82 99 Q108 104 110 128 Z" fill={`url(#${id}-jacket)`} stroke="#2f684d" strokeWidth="1.5" />
            <path d="M52 99 L64 114 L76 99" fill="none" stroke="#e9eef2" strokeWidth="2.4" strokeLinejoin="round" />
            <line x1="64" y1="114" x2="64" y2="128" stroke="#2f684d" strokeWidth="1.5" />
            {/* the neck */}
            <path d="M55 88 L55 100 Q64 106 73 100 L73 88 Z" fill="#cf9a72" />

            {/* the whistle on its cord */}
            <path d="M54 100 Q50 110 58 117" fill="none" stroke="#ec8b80" strokeWidth="1.6" />
            <path d="M74 100 Q78 110 70 117" fill="none" stroke="#ec8b80" strokeWidth="1.6" />
            <g transform="translate(64 119)">
                <rect x="-9" y="-4" width="14" height="8" rx="4" fill={`url(#${id}-metal)`} stroke="#7f8a94" strokeWidth="0.8" />
                <rect x="3" y="-3" width="8" height="4" rx="1.2" fill={`url(#${id}-metal)`} stroke="#7f8a94" strokeWidth="0.8" />
                <circle cx="-3" cy="0" r="1.6" fill="#7f8a94" />
            </g>

            {/* ears and the head */}
            <ellipse cx="38" cy="66" rx="5" ry="7" fill="#d9a77f" />
            <ellipse cx="90" cy="66" rx="5" ry="7" fill="#d9a77f" />
            <ellipse cx="64" cy="64" rx="26" ry="28" fill={`url(#${id}-skin)`} />

            {/* the cap: its crown, the bill, a small dartboard on the front */}
            <path d="M37 56 Q37 30 64 29 Q91 30 91 56 Z" fill={`url(#${id}-cap)`} stroke="#3a7d5d" strokeWidth="1.5" />
            <path d="M36 55 Q64 50 96 57 Q100 60 94 61 Q64 57 36 60 Z" fill="#3a7d5d" />
            <circle cx="64" cy="43" r="6" fill="#1c2a23" />
            <circle cx="64" cy="43" r="3.6" fill="#e9eef2" />
            <circle cx="64" cy="43" r="1.6" fill="#ec8b80" />

            {/* eyebrows, eyes and the smile */}
            <g fill="none" stroke="#6b4a33" strokeWidth="2.2" strokeLinecap="round">
                <path d={happy ? 'M47 63 Q52 60 57 63' : 'M47 64 Q52 62 57 64'} />
                <path d={happy ? 'M71 63 Q76 60 81 63' : 'M71 64 Q76 62 81 64'} />
            </g>
            {happy
                ? <g fill="none" stroke="#2b2420" strokeWidth="2.6" strokeLinecap="round">
                    <path d="M48 71 Q52 67 56 71" />
                    <path d="M72 71 Q76 67 80 71" />
                </g>
                : <g className="coach-blink" fill="#2b2420">
                    <ellipse cx="52" cy="71" rx="3" ry="3.4" />
                    <ellipse cx="76" cy="71" rx="3" ry="3.4" />
                    <circle cx="53" cy="70" r="0.9" fill="#ffffff" />
                    <circle cx="77" cy="70" r="0.9" fill="#ffffff" />
                </g>}
            <ellipse cx="45" cy="79" rx="4" ry="2.4" fill="#ec8b80" opacity="0.35" />
            <ellipse cx="83" cy="79" rx="4" ry="2.4" fill="#ec8b80" opacity="0.35" />
            <path d={happy ? 'M53 80 Q64 91 75 80' : 'M55 81 Q64 87 73 81'} fill={happy ? '#ffffff' : 'none'} stroke="#8a4b3c" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
};

export default CoachFace;
