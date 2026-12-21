    initialSpaceTier === "sandbox" ? "parcel-sandbox" : initialSpaceTier === "anna" ? "parcel-anna" : "parcel-harbor-plaza",
  );
  const [cloudParcelsReady, setCloudParcelsReady] = useState(false);
  const parcelSaveQueuesRef = useRef(new Map<string, Promise<void>>());

  useEffect(() => {
    let lastParcelId: string | null | undefined;
    let lastMinute = -1;
    const applyCurrentSharedEnvironment = () => {
      const position = avatarPosRef.current;
      const parcel = parcels.find((item) =>
        position.x >= item.minX && position.x <= item.maxX &&
        position.z >= item.minZ && position.z <= item.maxZ
      );
      const parcelId = parcel?.id ?? null;
      const now = new Date();
      const minute = now.getHours() * 60 + now.getMinutes();
      // Shared Day Cycles must keep advancing while the avatar remains in the
      // same Parcel. Reapply only when the minute or Parcel changes, not on
      // every 750ms position poll.
      if (parcelId === lastParcelId && minute === lastMinute) return;
      lastParcelId = parcelId;
      lastMinute = minute;
      const raw = parcel?.environment;
      try {
        const asset = raw ? parseEepAsset(raw) : regionSharedEnvironment;
        if (!asset) return;
        setEnvSettings((prev) => ({ ...prev, ...asset.sky, ...asset.water, ...interpolateDayCycle(asset.dayCycle, minute) }));
      } catch {
        // Invalid/legacy Parcel metadata must not interrupt the local environment.
      }
    };
    applyCurrentSharedEnvironment();
    const timer = window.setInterval(applyCurrentSharedEnvironment, 750);
    return () => window.clearInterval(timer);
  }, [parcels, regionSharedEnvironment]);


