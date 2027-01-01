import { SelectButton } from 'primereact/selectbutton';

import { toWinX01 } from '../../../rules/x01';
import { t } from '../../../utils/i18n';

/**
 * Two clear legs (X01, two players or teams): the deciding set, or the match
 * without sets, is won two legs ahead; level two legs past the target, one
 * sudden-death leg decides. game: the settings; onChange(true | false).
 */
const TwoClearLegsConfig = ({ game, onChange }) => {
    const target = toWinX01(game.legMode, game.numberOfLegs) || 1;
    // words as values: a choice of false would not show as chosen
    const options = [{ label: t('Off'), value: 'off' }, { label: t('On'), value: 'on' }];
    const sets = Number(game.numberOfSets) > 1;
    return (
        <div>
            <p className="setting-title">{t('Two clear legs')}</p>
            <div className="row mx-0 mt-0 setting-body">
                <div className="col d-flex flex-column align-items-center gap-2">
                    <SelectButton
                        value={game.twoClearLegs ? 'on' : 'off'}
                        onChange={(e) => e.value && onChange(e.value === 'on')}
                        options={options}
                        className="p-selectbutton-pills flex-wrap"
                        aria-label={t('Two clear legs')}
                    />
                    <span className="text-faint fs-8 text-center">
                        {game.twoClearLegs
                            ? sets
                                ? t('The deciding set is only won two legs ahead; at {{level}}–{{level}} one sudden-death leg decides.', { level: target + 2 })
                                : t('The match is only won two legs ahead; at {{level}}–{{level}} one sudden-death leg decides.', { level: target + 2 })
                            : t('Whoever reaches the legs first wins, also in the deciding set.')}
                    </span>
                </div>
            </div>
        </div>
    );
};

export default TwoClearLegsConfig;
