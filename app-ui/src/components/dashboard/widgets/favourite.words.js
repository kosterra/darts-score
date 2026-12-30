import { rulesText } from '../../tournaments/tournament.words';
import { gameOf } from '../../../rules/games';
import { chosenLabels, trainingOf } from '../../../rules/trainings';
import { t } from '../../../utils/i18n';

// the scorings of Around the Clock, as on its page
const ATC_SCORINGS = { Time: t('Against the clock'), Darts: t('Fewest darts') };

// what a favourite plays, in a few words (doubles first)
export const describeFavourite = (favourite) => {
    const words = settingsWords(favourite);
    return favourite.settings?.doubles ? [t('Doubles'), words].filter(Boolean).join(' · ') : words;
};

const settingsWords = (favourite) => {
    const { type, kind, settings } = favourite;
    if (type === 'training' && kind === 'atc') return [ATC_SCORINGS[settings.scoring], settings.mode].filter(Boolean).join(' · ');
    // X01: from what, how it ends, how long ("501 · Double Out · Best of 5 legs")
    if (type === 'x01') return [settings.startingScore, settings.legOutMode && t(settings.legOutMode), rulesText({ numberOfSets: 1, setMode: 'Best of', ...settings })].filter(Boolean).join(' · ');
    if (type === 'cricket') return t(settings.variant ?? 'Standard');
    if (type === 'elimination') return `${settings.targetScore} · ${t(settings.gameOutMode ?? 'Double Out')}`;
    if (type === 'clock') return t(settings.mode ?? 'All');
    const definition = type === 'training' ? trainingOf(kind) : gameOf(kind);
    return chosenLabels(definition, settings).map(label => t(label)).join(' · ');
};
