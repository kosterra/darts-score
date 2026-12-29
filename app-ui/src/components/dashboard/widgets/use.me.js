import { useAuth } from '../../../utils/auth.context';
import { useMyPlayers, playerInClub } from '../../../utils/use.my.players';

// the user's player in the selected club (null: they do not play in it), for the widgets of their own
export const useMe = () => {
    const { activeClub, isGlobalAdmin } = useAuth();
    return playerInClub(useMyPlayers(!isGlobalAdmin), activeClub?.id);
};
