import SectionTitle from "../../components/section-title";
import Widget from "../../components/widget";
import ParticipantsList from "./list";
import { getSupabase } from "../../utils/supabase";
import { useCallback, useEffect, useState, useRef } from "react";
import { useRecoilValue } from "recoil";
import { CurrentRoute } from "../../store/atoms/global";
import AddParticipantModal from "../../components/modals/add-participant";
import TextInput from "../../components/input";
import Select from "../../components/select";
import { CATEGORIES, getLoggedUser } from "../../utils";
import { sort } from 'fast-sort';
import { useRouter } from "next/router";
import Button from "../../components/button";
import JSZip from "jszip";
import { saveAs } from 'file-saver';
import Spinner from "../../components/spinner";
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

const getLastCheckInMs = (participant) => {
    const checkIns = participant?.check_ins ?? [];
    if (!checkIns.length) return Number.POSITIVE_INFINITY;

    const latestTimestamp = Math.max(...checkIns.map(({ created_at }) => Date.parse(created_at) || 0));
    return latestTimestamp || Number.POSITIVE_INFINITY;
};

const compareByPoints = (a, b) => {
    const pointsDifference = Number(b?.points ?? 0) - Number(a?.points ?? 0);
    if (pointsDifference) return pointsDifference;

    const checkInDifference = getLastCheckInMs(a) - getLastCheckInMs(b);
    if (checkInDifference) return checkInDifference;

    const numberDifference = Number(a?.participant_number ?? Number.POSITIVE_INFINITY)
        - Number(b?.participant_number ?? Number.POSITIVE_INFINITY);
    if (numberDifference) return numberDifference;

    return (a?.profile?.name ?? a?.full_name ?? '').localeCompare(b?.profile?.name ?? b?.full_name ?? '');
};

const ParticipantsPage = ({ isPrivateView = true }) => {
    const loggedUser = getLoggedUser();
    const router = useRouter();
    const supabase = getSupabase();
    const [isOpen, setIsOpen] = useState(false);
    const [isLoading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [participantNumberQuery, setParticipantNumberQuery] = useState('');
    const [fullList, setFullList] = useState([]);
    const [filteredData, setFilteredData] = useState([]);
    const [data, setData] = useState([]);
    const currentRoute = useRecoilValue(CurrentRoute);
    const [selectedUser, setSelectedUser] = useState(null);
    const [category, setCategory] = useState('');
    const [order, setOrder] = useState('points');
    const [isDownloading, setIsDownloading] = useState(false);
    const [totalCount, setTotalCount] = useState(0);
    const [currentCount, setCurrentCount] = useState(0);
    const [isPollingEnabled, setIsPollingEnabled] = useState(false);
    const intervalRef = useRef(null);

    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (mounted && !loggedUser && isPrivateView) {
            router.push('/login');
        }
    }, [mounted]);



    const getData = useCallback(async (showLoading) => {
        if (!currentRoute.id) return;
        setLoading(showLoading);

        try {
            // Fetch event profiles
            const { data: eventProfiles, error: eventProfileError } = await supabase
                .from("event_profile")
                .select(`
                    *,
                    profile: profile_id (*),
                    route: route_id (*)
                `)
                .eq('route_id', currentRoute.id)
                .gt('participant_number', 0);

            if (eventProfileError) throw eventProfileError;

            // Fetch check-ins in chunks of profile_ids to avoid the PostgREST max rows limit (typically 5000)
            const profileIds = eventProfiles.map(profile => profile.profile_id).filter(Boolean);
            const chunkSize = 50;
            const chunks = [];
            for (let i = 0; i < profileIds.length; i += chunkSize) {
                chunks.push(profileIds.slice(i, i + chunkSize));
            }

            const checkInsPromises = chunks.map(chunk =>
                supabase
                    .from("check_ins")
                    .select(`
                        *,
                        checkpoints:checkpoint_id (icon)
                    `)
                    .eq('route_id', currentRoute.id)
                    .in('profile_id', chunk)
            );

            const checkInsResults = await Promise.all(checkInsPromises);

            // Check for errors
            for (const res of checkInsResults) {
                if (res.error) throw res.error;
            }

            const checkIns = checkInsResults.flatMap(res => res.data || []);

            // URL of the challenge icon
            const challengeIconUrl = 'https://aezxnubglexywadbjpgo.supabase.in/storage/v1/object/public/pictures/icons/challenges.png';

            // Merge the check-ins data with event profiles and count regular and challenge check-ins
            const mergedResults = eventProfiles.map(profile => {
                const relatedCheckIns = checkIns.filter(
                    checkIn => checkIn.profile_id === profile.profile_id && checkIn.route_id === profile.route_id
                );

                // Count challenge and regular check-ins
                const challengeCheckinsCount = relatedCheckIns.filter(
                    checkIn => checkIn.checkpoints?.icon === challengeIconUrl
                ).length;

                const regularCheckinsCount = relatedCheckIns.length - challengeCheckinsCount;

                return {
                    ...profile,
                    check_ins: relatedCheckIns,
                    challenge_checkins_number: challengeCheckinsCount,
                    regular_checkins_number: regularCheckinsCount
                };
            });

            // Even if no check-ins exist, the event_profiles will be kept
            mergedResults.forEach(profile => {
                if (!profile.check_ins.length) {
                    profile.challenge_checkins_number = 0;
                    profile.regular_checkins_number = 0;
                }
            });

            // Set the full list of participants once the data is ready
            setFullList(mergedResults);
            setLoading(false);
        } catch (e) {
            console.log("Error fetching data", e);
            setFullList([]);
            setLoading(false);
        }
    }, [currentRoute]);

    useEffect(() => {
        // Apply the filter whenever the category, search query, or full list changes
        const filtered = fullList.filter((item) => {
            const categoryMatch = category === 'all' || !category
                ? true
                : category === 'female'
                    ? item.gender?.toLocaleLowerCase() === 'female'
                    : category === 'couple'
                        ? item.is_couple === true
                        : category === 'team'
                            ? item.is_team === true
                            : item.category?.toLocaleLowerCase() === category.toLocaleLowerCase();

            const participantName = item.profile?.name ?? item.full_name ?? '';
            const searchMatch = searchQuery
                ? participantName.toLocaleLowerCase().includes(searchQuery.toLocaleLowerCase())
                : true;

            const participantNumberMatch = participantNumberQuery.trim()
                ? String(item.participant_number ?? '').includes(participantNumberQuery.trim())
                : true;

            return categoryMatch && searchMatch && participantNumberMatch;
        });

        setFilteredData(filtered);
    }, [category, searchQuery, participantNumberQuery, fullList]);

    const handleClose = () => {
        setIsOpen(false);
        if (selectedUser) getData();
        setSelectedUser(null);
    };

    const getMarkers = () => {
        if (!searchQuery) return data.map((i, idx) => ({ latitude: i.current_lat, longitude: i.current_lng, id: i.id, text: i.position }));
        const newData = filteredData;
        return newData.map((i) => ({ latitude: i.current_lat, longitude: i.current_lng, id: i.id, text: i.position }));
    };

    const handleEdit = (u) => {
        setSelectedUser(u);
    };

    const handlePolling = useCallback(() => {
        if (isPollingEnabled) {
            if (intervalRef.current) clearInterval(intervalRef.current);
            intervalRef.current = setInterval(() => getData(false), 10000);
        } else {
            if (intervalRef.current) clearInterval(intervalRef.current);
        }
    }, [getData, isPollingEnabled]);

    useEffect(() => {
        handlePolling();

        return () => clearInterval(intervalRef.current);
    }, [handlePolling]);

    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.hidden) {
                clearInterval(intervalRef.current);
            } else {
                handlePolling();
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            clearInterval(intervalRef.current);
        };
    }, [handlePolling]);

    const togglePolling = () => setIsPollingEnabled(!isPollingEnabled);

    useEffect(() => {
        getData(true);
    }, [getData, isOpen, currentRoute]);

    useEffect(() => {
        let orderedData = [...filteredData]; // Create a copy of the data array to avoid mutating state directly

        switch (order) {
            case 'points':
                orderedData.sort(compareByPoints);
                break;
            case 'name':
                orderedData = sort(orderedData).asc(u => u.profile?.name ?? u.full_name ?? '');
                break;
            case 'participant_number':
                orderedData = sort(orderedData).asc(u => parseInt(u.participant_number));
                break;
            default:
                break;
        }

        setData(orderedData.map((l, idx) => ({ ...l, position: idx + 1 })));
    }, [order, filteredData]);

    const handleDownload = async () => {
        setIsDownloading(true);
        try {
            const { data: feed } = await supabase.from('feeds').select().eq('route_id', 106);
            const zip = new JSZip();
            setTotalCount(feed.length);
            setCurrentCount(1);
            let interval = null;

            for (let i = 0; i < feed.length; i++) {
                const item = feed[i];
                const { data } = await supabase
                    .storage
                    .from('pictures')
                    .download(item.photo_url);
                zip.file(item.photo_url, data, { base64: false });
                setCurrentCount(i + 1);
            }

            const content = await zip.generateAsync({ type: "blob" });
            saveAs(content, "rally_images.zip");

        } catch (e) {
            setIsDownloading(false);
        }

        setIsDownloading(false);
    };

    if (!mounted || (!loggedUser && isPrivateView)) return null;

    return (
        <div>
            <ToastContainer theme="dark" position="bottom-right" />

            {isPrivateView && loggedUser && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8 pt-4">
                    <div className="flex flex-col">
                        <div className="text-xs uppercase font-bold tracking-widest text-yellow-500 mb-2">
                            DETALLES DE EVENTO
                        </div>
                        <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tighter">
                            Participantes
                        </h1>
                    </div>
                    <Button
                        className="w-full sm:w-auto bg-yellow-500 hover:bg-yellow-400 text-black px-8 py-3 rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-xl shadow-yellow-500 hover:scale-[1.02] active:scale-[0.98]"
                        onClick={() => {
                            getData(false);
                            setIsOpen(true);
                        }}
                    >
                        + Nuevo participante
                    </Button>
                </div>
            )}

            <div className="premium-card p-4 sm:p-6 mb-8">
                <div className="flex flex-col gap-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <TextInput
                            label={'Búsqueda por nombre'}
                            type='text'
                            placeholder='Nombre del participante...'
                            value={searchQuery}
                            onChange={setSearchQuery}
                            className="search-input-premium w-full"
                        />
                        <TextInput
                            label={'Búsqueda por número'}
                            type='text'
                            placeholder='Número del participante...'
                            value={participantNumberQuery}
                            onChange={setParticipantNumberQuery}
                            className="search-input-premium w-full"
                        />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Select
                            label="Categoría"
                            className='bg-neutral-800 border-neutral-800 text-neutral-200 rounded-2xl'
                            placeholder='Todas las categorías'
                            showEmpty
                            items={CATEGORIES}
                            onChange={(e) => setCategory(e?.id ?? '')}
                        />
                        <Select
                            label="Ordenar Por"
                            className='bg-neutral-800 border-neutral-800 text-neutral-200 rounded-2xl'
                            placeholder='Seleccionar'
                            items={[
                                { id: 'points', title: 'Puntos' },
                                { id: 'name', title: 'Nombre' },
                                { id: 'participant_number', title: 'Número' }
                            ]}
                            selected={order}
                            onChange={(e) => setOrder(e?.id)}
                        />
                    </div>
                    <div className="flex items-center bg-neutral-800 rounded-2xl px-4 py-3 border border-neutral-700">
                        <label className="flex items-center space-x-3 cursor-pointer group">
                            <input
                                type="checkbox"
                                className="form-checkbox h-5 w-5 text-yellow-500 rounded-lg border-neutral-700 bg-neutral-900 focus:ring-0 focus:ring-offset-0 transition-all"
                                checked={isPollingEnabled}
                                onChange={togglePolling}
                            />
                            <span className="text-xs font-bold uppercase tracking-widest text-neutral-400 group-hover:text-white transition-colors">
                                Actualización en tiempo real
                            </span>
                        </label>
                    </div>
                </div>
            </div>

            <div className="premium-card overflow-hidden">
                <div className='flex flex-col bg-transparent'>
                    <ParticipantsList
                        isLoading={isLoading}
                        initialData={data}
                        onReload={getData}
                        isFiltered={!!searchQuery || !!participantNumberQuery || !!category}
                        onEdit={handleEdit}
                        isPrivateView={isPrivateView}
                    />
                </div>
            </div>
            <AddParticipantModal isOpen={isOpen || !!selectedUser} onClose={handleClose} allList={fullList} user={selectedUser} />

            <style jsx global>{`
                .search-input-premium input {
                    background: #171717 !important;
                    border: 1px solid #262626 !important;
                    border-radius: 1rem !important;
                    color: #ffffff !important;
                }
                .search-input-premium input::placeholder {
                    color: #737373 !important;
                }
                .search-input-premium input:focus {
                    border-color: #eab308 !important;
                    box-shadow: 0 0 0 2px rgba(234, 179, 8, 0.2) !important;
                }
            `}</style>
        </div>
    );
};

export default ParticipantsPage;
