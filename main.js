// --- CONFIGURATION DES SOUS-TITRES ET LANGUES ---
const LANG_CONFIG = {
    fr: {
        label: "Français",
        folders: ["French"]
    },
    en: {
        label: "English",
        folders: ["English"]
    }
}

const disabledByDefault=["Tous les boss de Dark Souls 3 d'affilée sans mourir"]

let games_amount=0
let transcriptsByLang = {}
let transcripts = {}
let rawVideos = []
let current_round = 1
let max_rounds = parseInt(localStorage.getItem("great_guess_max_rounds") || "15")
let correct_titles_count = 0
let is_game_over = false
let is_game_started = false
let disabledVideos = new Set()
let manualVideos={} // language:set
let durations, francais_anglais, anglais_francais, manual_aliases, title_map, phrases, current_question, ids, current_lang, ytPlayer, start_segment, availableVideos, login_discord
let pseudo=localStorage.getItem("great_guess_pseudo")
const is_logged_in = () => localStorage.getItem("great_guess_logged") === "true"
let youtube_consent=localStorage.getItem("great_guess_youtube_consent") === "true"
let is_game_id_revealed = true
let searchCandidates = []
let activeSuggestionIndex = -1
let score = 0
let validated = false
let allow_blank = (localStorage.getItem("great_guess_blank") || "true") !== "false"
let play_with_automatic = (localStorage.getItem("great_guess_automatic") || "true") !== "false"
let show_time_preview = (localStorage.getItem("great_guess_time_preview") || "true") !== "false"
let send_stats = (localStorage.getItem("great_guess_send_stats") || "true") !== "false"
let current_difficulty = localStorage.getItem("great_guess_difficulty") || "normal"
const BLANK_PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
let youtube_requested = false
let youtube_api_ready=false
let youtube_pending = null
let totalquestions = []
let summary_detailed = false
let leaderboard_entries = []
let leaderboard_request_id = 0
const score_by_lengths={
    5:{
        "valid":200,
        "perfect":1600
    },
    15:{
        "valid":500,
        "perfect":4000
    },
    30:{
        "valid":900,
        "perfect":7500
    }
}
const difficulties = {
    normal: {
        fonction: normal_difficulty,
        sidebar: true,
        extend_context: true,
        suggestions: true,
        description: "Suggestions actives, extrait rallongé après réponse et liste des vidéos disponible."
    },
    hard: {
        fonction: hardcore_difficulty,
        sidebar: false,
        extend_context: true,
        suggestions: true,
        description: "Plus de liste de vidéos et plus de possibilité d'utiliser des raccourcis pour les vidéos. "
    },
    hardcore: {
        fonction: hardcore_difficulty,
        sidebar: false,
        extend_context: true,
        suggestions: false,
        description: "Le titre est demandé (plus de possibilité d'utiliser des raccourcis). Aucune aide visuelle. "
    },
    perfect: {
        fonction: perfect_difficulty,
        sidebar: false,
        extend_context: false,
        suggestions: false,
        description: "C'est le moment d'être parfaits : aucune aide, et le titre doit être correct au caractère près"
    }
}

/* --- LOGIQUE DU GAMEPLAY --- */

function get_phrases(transcripts) {
    let out = []
    for (const [title, subs] of Object.entries(transcripts)) {
        if (disabledVideos.has(title)) continue
        if (!play_with_automatic){
            const titleFR = anglais_francais[title] || title
            const titleEN = francais_anglais[title] || title
            const currentSet = manualVideos[current_lang] || new Set()
            if (!currentSet.has(title) && !currentSet.has(titleFR) && !currentSet.has(titleEN)) continue
        }
        if (subs !== null && subs !== undefined && Array.isArray(subs)) {
            for (const sub of subs) {
                out.push([title, sub.text, sub.start, sub.duration])
            }
        }
    }
    return out
}

function close_phrases(ind, lengthMin) {
    const title = phrases[ind][0]
    let left = ind
    let right = ind
    let total = phrases[ind][1].length
    while (total < lengthMin) {
        let expanded = false
        if (left > 0 && phrases[left - 1][0] === title) {
            left--
            total += phrases[left][1].length
            expanded = true
        }
        if (total >= lengthMin) break
        if (right < phrases.length - 1 && phrases[right + 1][0] === title) {
            right++
            total += phrases[right][1].length
            expanded = true
        }
        if (!expanded) break
    }
    let renvoi = []
    for (let i = left; i <= right; i++) {
        renvoi.push(i)
    }
    return renvoi
}

function get_question() {
    let ind
    do {
        ind = Math.floor(Math.random() * phrases.length)
    } while (phrases[ind][3] <= 0.5)
    return close_phrases(ind, 50)
}

function score_guess_quadratic(guessTime, startTime, videoDuration) {
    let error = Math.abs(guessTime - startTime)
    let maxError = videoDuration * Math.max(0.2, (0.80 - 0.5 * ((Math.max(0, videoDuration - 300)) / 7200) ** 0.2))
    if (error >= maxError) return 0
    let errorRatio = error / maxError
    let new_score = 200 * Math.pow(1.02 - errorRatio, 1.4)
    return Math.min(new_score, 200)
}

function format_phrase(text) {
    if (!text) return ""
    return text
        .replace(/\n/g, " ")
        .replace(/<i>/gi, '<span class="not-italic">')
        .replace(/<\/i>/gi, '</span>')
}

function new_question(focusInput = true) {
    stop_video()
    if (transcriptsByLang[current_lang]) {
        transcripts = transcriptsByLang[current_lang]
        phrases = get_phrases(transcripts)
    }
    const video_title_input=document.getElementById("video_title")
    if (difficulties[current_difficulty].fonction===normal_difficulty){
        video_title_input.placeholder="Titre ou thème de la vidéo..."
    }
    else {
        video_title_input.placeholder="Titre de la vidéo..."
    }
    if (!phrases || phrases.length === 0) return
    const indices = get_question()
    current_question = indices

    const center_idx = current_question[current_question.length >> 1]
    window.current_quote_signature = {
        title: phrases[center_idx][0],
        start: phrases[center_idx][2]
    }
    const phrase = indices.map(i => phrases[i][1].trim()).join(" ")

    totalquestions.push({ "phrase": phrase, "real_video": null, "real_time": null, "guessed_time": null, "guessed_video": null, "time_video": null, "time_moment": null, "score": 0, "raw_guessed_video": null, "time_input":null, "video_duration":null})
    start_segment = Date.now()

    document.getElementById("phrase").innerHTML = `<span>« ${format_phrase(phrase)} »</span>`

    const titleInput = document.getElementById("video_title")
    const timeInput = document.getElementById("time_input")
    titleInput.value = ""
    timeInput.value = ""
    timeInput.classList.remove("input-error")
    hide_suggestions()
    document.getElementById("suivant").classList.add("hidden")
    document.getElementById("video_title").classList.remove("input-error")

    const nextBtn = document.getElementById("suivant")
    if (max_rounds > 0 && current_round >= max_rounds) {
        nextBtn.innerText = "Voir les résultats"
    } else {
        nextBtn.innerText = "Question suivante"
    }

    document.getElementById("button_title").classList.remove("hidden")
    titleInput.classList.remove("hidden")
    timeInput.classList.add("hidden")
    document.getElementById("button_time").classList.add("hidden")
    const playerDiv = document.getElementById("video_player");
    playerDiv.className = "absolute -left-[9999px] opacity-0 pointer-events-none w-full";
    document.getElementById("time_wrapper").classList.add("hidden")
    document.getElementById("time_help_box").classList.add("hidden")
    update_time_preview()

    const hintBox = document.getElementById("video_info_hint")
    if (hintBox) {
        hintBox.innerHTML = ""
        hintBox.classList.add("hidden")
    }

    validated = false
    document.getElementById("result").innerHTML = ""

    if (focusInput) {
        setTimeout(() => titleInput.focus(), 100)
    }
}

function normal_difficulty(rawInput, expectedTitle) {
    const guessed_title = title_map[normalize(rawInput)]
    return (guessed_title && francais_anglais[guessed_title] === expectedTitle)
}
function hardcore_difficulty(rawInput, expectedTitle) {
    return (overnormalyze(rawInput) === overnormalyze(anglais_francais[expectedTitle]))
}
function perfect_difficulty(rawInput, expected_title) {
    return (rawInput.trim() === anglais_francais[expected_title])
}
function overnormalyze(title) {
    return (title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, ""))
}

async function submit_title() {
    if (validated) return
    const video_input = document.getElementById("video_title")
    if (video_input.value.trim() === "" && !allow_blank) {
        video_input.classList.add("input-error")
        return
    }
    video_input.classList.remove("input-error")
    if (window.background_load_promise) {
        const originalVal = video_input.value
        video_input.disabled = true

        await window.background_load_promise

        video_input.disabled = false
        video_input.value = originalVal
        if (validated) return
    }
    validated = true
    if (score===0 && current_round===1) {
        games_amount++
        totalquestions = [totalquestions[totalquestions.length - 1]]
    }

    hide_suggestions()
    const rawInput = document.getElementById("video_title").value
    const guessed_title = title_map[normalize(rawInput)]
    const expected_title = phrases[current_question[current_question.length >> 1]][0]
    const shouldExtend = difficulties[current_difficulty]?.extend_context ?? true
    const indcontext = shouldExtend
        ? close_phrases(current_question[current_question.length >> 1], 180)
        : current_question

    const expandedPhrase = indcontext.map(i => phrases[i][1].trim()).join(" ")
    const playback_start_time = phrases[indcontext[0]][2]

    totalquestions[totalquestions.length - 1]["time_video"] = Date.now() - start_segment
    totalquestions[totalquestions.length - 1]["guessed_video"] = guessed_title
    totalquestions[totalquestions.length - 1]["raw_guessed_video"] = rawInput
    totalquestions[totalquestions.length - 1]["real_video"] = anglais_francais[expected_title]
    start_segment = Date.now()

    // Formatage propre avec ellipsis uniquement en cas d'extension
    const formattedPhrase = shouldExtend ? `<span>« ... ${format_phrase(expandedPhrase)} ... »</span>` 
    : `<span>« ${format_phrase(expandedPhrase)} »</span>`

    let affichage = ""
    if (difficulties[current_difficulty].fonction(rawInput, expected_title)) {
        correct_titles_count++
        animate_points(200)
        affichage = `
            <div class="space-y-1">
                <p class="text-xl font-bold text-success">Bon titre ! (+200 pts)</p>
                <p class="text-base text-base-content/80">Vidéo : <strong>"${guessed_title}"</strong></p>
            </div>
        `

        document.getElementById("phrase").innerHTML = formattedPhrase

        const totalDuration = durations[ids[expected_title]]
        const hintBox = document.getElementById("video_info_hint")
        if (hintBox) {
            hintBox.innerHTML = `
                <div class="inline-flex items-center gap-2 bg-base-200 text-primary px-4 py-1.5 rounded-full border border-base-300 text-sm font-semibold">
                    <svg class="w-4 h-4 text-primary shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    <span>Durée totale :</span>
                    <span class="font-mono text-base-content">${seconds_to_hms(totalDuration)}</span>
                </div>
            `
            hintBox.classList.remove("hidden")
        }
        if (!localStorage.getItem("time_helped_v2")) {
            const time_help = document.getElementById("time_help_box")
            if (time_help) time_help.classList.toggle("hidden")
            localStorage.setItem("time_helped_v2", true)
        }
        document.getElementById("time_wrapper").classList.remove("hidden")
        update_time_preview()

        const timeInput = document.getElementById("time_input")
        timeInput.classList.remove("hidden")
        document.getElementById("button_time").classList.remove("hidden")
        setTimeout(() => timeInput.focus(), 100)
    } else {
        animate_points(0)
        totalquestions[totalquestions.length - 1]["real_time"] = playback_start_time
        const userEntered = rawInput.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
        affichage = `
            <div class="space-y-1">
                <p class="text-xl font-bold text-error">Mauvais titre ! (+0 pt)</p>
                <i class="text-base text-base-content/60">Votre réponse : « <strong>${userEntered}</strong> »</i>
                <p class="text-base text-base-content/80">La vidéo était « <strong>${anglais_francais[expected_title]}</strong> » à <strong>${seconds_to_hms(playback_start_time)}</strong>.</p>
            </div>
        `

        document.getElementById("phrase").innerText = `« ... ${expandedPhrase.replace("\n", " ")} ... »`

        play_video(expected_title, playback_start_time)
        document.getElementById("suivant").classList.remove("hidden")
        setTimeout(() => document.getElementById("suivant").focus(), 100)
    }

    document.getElementById("video_title").classList.add("hidden")
    document.getElementById("button_title").classList.add("hidden")
    document.getElementById("result").innerHTML = affichage
}

function submit_time() {
    const expected_title = phrases[current_question[current_question.length >> 1]][0]
    const guess_time_str = document.getElementById("time_input").value
    const secondsGuessed = hms_to_seconds(guess_time_str)
    const timeInput = document.getElementById("time_input")

    if (isNaN(secondsGuessed)) {
        timeInput.classList.add("input-error")
        return
    }

    timeInput.classList.remove("input-error")
    const exact_quote_start = phrases[current_question[0]][2]
    const shouldExtend = difficulties[current_difficulty]?.extend_context ?? true
    const indcontext = shouldExtend ? close_phrases(current_question[current_question.length >> 1], 180) : current_question
    const playback_start_time = phrases[indcontext[0]][2]

    const durationvideo = durations[ids[expected_title]]
    const new_score = Math.round(score_guess_quadratic(secondsGuessed, exact_quote_start, durationvideo))
    totalquestions[totalquestions.length - 1]["real_time"] = exact_quote_start
    totalquestions[totalquestions.length - 1]["score"] = 200 + new_score
    totalquestions[totalquestions.length - 1]["time_moment"] = Date.now() - start_segment
    totalquestions[totalquestions.length - 1]["guessed_time"] = secondsGuessed
    totalquestions[totalquestions.length - 1]["video_duration"] = durationvideo
    totalquestions[totalquestions.length - 1]["time_input"] = guess_time_str

    animate_points(new_score)

    // Affichage enrichi des points d'estimation sur l'écran du lecteur vidéo
    const resultHtml = `
        <div class="space-y-2 bg-base-200/50 p-4 rounded-xl border border-base-300">
            <div class="text-2xl font-black ${new_score > 0 ? 'text-success' : 'text-warning'}">
                + ${new_score} points
            </div>
            <div class="text-sm md:text-base text-base-content/90">
                Moment exact : <strong>${seconds_to_hms(exact_quote_start)}</strong> 
                <span class="mx-1">•</span> Votre estimation : <strong>${seconds_to_hms(secondsGuessed)}</strong> 
                <span class="mx-1">•</span> Écart : <strong>${seconds_to_hms(Math.abs(exact_quote_start - secondsGuessed))}</strong>
            </div>
        </div>
    `

    play_video(expected_title, playback_start_time)

    document.getElementById("result").innerHTML = resultHtml

    document.getElementById("video_player").classList.remove("hidden")
    document.getElementById("time_wrapper").classList.add("hidden")
    document.getElementById("time_help_box").classList.add("hidden")
    update_time_preview()
    timeInput.classList.add("hidden")
    document.getElementById("button_time").classList.add("hidden")

    const nextBtn = document.getElementById("suivant")
    nextBtn.classList.remove("hidden")
    setTimeout(() => nextBtn.focus(), 100)
}

/* --- CHARGEMENT DES DONNÉES --- */

async function load_language_transcripts(langKey) {
    const config = LANG_CONFIG[langKey]
    if (!config || !config.folders) return {}

    try {
        const indexPromises = config.folders.map(folder =>
            fetch(`./data_videos/transcripts/${folder}/index.json`)
                .then(res => res.ok ? res.json().then(fileList => ({ folder, fileList })) : null)
                .catch(() => null)
        )

        const folderIndices = (await Promise.all(indexPromises)).filter(Boolean)

        const filePromises = []
        folderIndices.forEach(({ folder, fileList }) => {
            fileList.forEach(filename => {
                filePromises.push(
                    fetch(`./data_videos/transcripts/${folder}/${filename}`)
                        .then(res => res.ok ? res.json() : null)
                        .catch(() => null)
                )
            })
        })

        const results = await Promise.all(filePromises)

        let mergedTranscripts = {}
        results.forEach(data => {
            if (data && typeof data === "object" && !Array.isArray(data)) {
                for (const [titleKey, subs] of Object.entries(data)) {
                    if (!Array.isArray(subs)) continue

                    const canonicalTitle = francais_anglais[titleKey] || titleKey
                    const cleanedSubs = subs.map(sub => {
                        const parsedStart = parseFloat(sub.start ?? sub.start_time ?? 0);
                        return {
                            text: sub.text || sub.content || "",
                            start: isNaN(parsedStart) ? 0 : parsedStart,
                            duration: parseFloat(sub.duration ?? sub.dur ?? 2.0)
                        };
                    }).filter(sub => sub.text.trim().length > 0);

                    mergedTranscripts[canonicalTitle] = cleanedSubs
                }
            }
        })

        return mergedTranscripts
    } catch (err) {
        console.warn(`Erreur lors du chargement de la langue : ${langKey}`, err)
        return {}
    }
}

async function load_data_background() {
    try {
        const langKeys = Object.keys(LANG_CONFIG)
        const langPromises = langKeys.map(lang =>
            load_language_transcripts(lang).then(transcripts => ({ lang, transcripts }))
        )

        const langResults = await Promise.all(langPromises)

        langResults.forEach(({ lang, transcripts }) => {
            transcriptsByLang[lang] = transcripts
        })

        transcripts = transcriptsByLang[current_lang] || {}
        title_map = build_title_aliases(transcripts, manual_aliases)
        phrases = get_phrases(transcripts)

        if (window.current_quote_signature && current_question) {
            const p = window.current_quote_signature
            const targetTitle = p.title

            let foundIndex = -1
            for (let i = 0; i < phrases.length; i++) {
                if (phrases[i][0] === targetTitle && Math.abs(phrases[i][2] - p.start) < 0.1) {
                    foundIndex = i
                    break
                }
            }

            if (foundIndex !== -1) {
                current_question = close_phrases(foundIndex, 50)
            }
        }

    } catch (err) {
        console.error("Erreur de chargement en tâche de fond :", err)
    }
}

function normalize(text) {
    return text ? text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase().trim() : ""
}

function build_title_aliases(transcripts, manual_aliases) {
    let map = {}
    for (const title in transcripts) {
        if (transcripts[title] !== null) {
            map[normalize(title)] = title
        }
    }
    for (const real_title in manual_aliases) {
        if (manual_aliases[real_title]) {
            manual_aliases[real_title].forEach(alias => {
                map[normalize(alias)] = real_title
            })
        }
        map[normalize(real_title)] = real_title
    }
    return map
}

function build_search_candidates(availableVideos, manual_aliases, anglais_francais) {
    let candidates = []
    availableVideos.forEach(v => {
        const titleEN = v.title
        const titleFR = anglais_francais[titleEN] || titleEN

        let searchTerms = [titleFR, titleEN]
        if (manual_aliases[titleFR]) searchTerms.push(...manual_aliases[titleFR])
        if (manual_aliases[titleEN]) searchTerms.push(...manual_aliases[titleEN])

        candidates.push({
            display: titleFR,
            searchTerms: searchTerms.map(term => normalize(term))
        })
    })
    return candidates
}

/* --- FORMATTAGE & PARSEUR HMS --- */

function seconds_to_hms(seconds,extended=false) {
    if (isNaN(seconds) || seconds < 0) return "00:00"
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    const s = Math.round(seconds % 60)
    const pad = x => x.toString().padStart(2, "0")
    const parts = []
    if (!extended){
        if (h > 0) parts.push(`${h}:`)
        parts.push(`${pad(m)}:`)
        parts.push(`${pad(s)}`)
    }
    else{
        if (h>0){
            if (h>1) parts.push(`${h} heures `)
            else parts.push(`1 heure `)
        }
        if (m>0){
            if (m>1) parts.push(`${m} minutes `)
            else parts.push(`1 minute `)
        }
        if (s>0){
            if (s>1) parts.push(`${s} secondes`)
            else parts.push(`${s} seconde`)
        }
    }
    return parts.join("")

}

function hms_to_seconds(input) {
    if (!input) return NaN
    let str = input.trim().toLowerCase().replace(",", ".")

    if (str.includes("h") || str.includes("m") || str.includes("s")) {
        const hMatch = str.match(/(\d+)\s*h/)
        const mMatch = str.match(/(\d+)\s*m/)
        const sMatch = str.match(/(\d+)\s*s/)

        const h = hMatch ? parseInt(hMatch[1], 10) : 0
        let m = mMatch ? parseInt(mMatch[1], 10) : 0
        let s = sMatch ? parseInt(sMatch[1], 10) : 0

        if (!mMatch && hMatch) {
            const afterH = str.split("h")[1]
            const trailingDigits = afterH ? afterH.match(/^\s*(\d+)/) : null
            if (trailingDigits && !afterH.includes("s")) {
                m = parseInt(trailingDigits[1], 10)
            }
            else if (trailingDigits && afterH.includes("s")) {
                const sDigits = afterH.match(/(\d+)\s*s/)
                if (sDigits) {
                    s = parseInt(sDigits[1], 10)
                }
            }
        }
        if (!sMatch && mMatch) {
            const afterM = str.split("m")[1]
            const trailingDigits = afterM ? afterM.match(/^\s*(\d+)/) : null
            if (trailingDigits) {
                s = parseInt(trailingDigits[1], 10)
            }
        }

        return h * 3600 + m * 60 + s
    }

    if (str.includes(":")) {
        const parts = str.split(":").map(p => parseInt(p, 10))
        if (parts.some(isNaN)) return NaN;
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
        if (parts.length === 2) return parts[0] * 60 + parts[1]
    }

    const num = parseFloat(str)
    return isNaN(num) ? NaN : Math.round(num * 60)
}

/* --- GESTION DES MANCHES ET DU SCORE --- */

function update_round_display() {
    const roundEl = document.getElementById("round_display")
    if (!roundEl) return
    if (max_rounds === 0) {
        roundEl.innerText = `${current_round} / ∞`
    } else {
        roundEl.innerText = `${current_round} / ${max_rounds}`
    }
    const roundSelect = document.getElementById("round_select")
    if (roundSelect){
        roundSelect.value = max_rounds.toString()
    }
}

function change_max_rounds(val) {
    max_rounds = parseInt(val, 10)
    localStorage.setItem("great_guess_max_rounds", max_rounds)
    if (max_rounds!=0) document.getElementById("lb_round_select").value=max_rounds
    load_leaderboard()
}

function reset_game() {
    score = 0
    correct_titles_count = 0
    current_round = 1
    is_game_over = false
    is_game_started = false

    window.current_quote_signature = null

    stop_video()
    const roundSelect = document.getElementById("round_select")
    if (roundSelect) roundSelect.disabled = false

    const refreshBtn = document.getElementById("refresh_videos")
    if (refreshBtn) refreshBtn.style.display = "inline-block"

    const display = document.getElementById("points_display")
    if (display) display.innerText = "Points : 0"

    disabledByDefault.forEach(title => {
        disabledVideos.add(title)
    })

    update_round_display()
    update_highscore_display()
    update_difficulty_badges()
    totalquestions = []

    document.getElementById("quiz_content").classList.remove("hidden")
    document.getElementById("game_over_screen").classList.add("hidden")
    refresh_active_pool()
}

function next_round() {
    if (max_rounds > 0 && current_round >= max_rounds) {
        show_game_over()
    } else {
        current_round++
        update_round_display()
        new_question()
    }
}

function show_unlock_difficulty() {
    const message = "Mais c'est que vous êtes pro à ce jeu dis donc ! On va pouvoir corser ça un peu, allez voir la difficulté **Parfait** dans les paramètres 😼"
    const modal = document.getElementById("unlock_modal")
    const msgEl = document.getElementById("unlock_modal_message")
    if (!modal) return

    if (msgEl) {
        msgEl.innerHTML = message.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    }
    update_difficulty_options()
    modal.showModal()
}

async function show_game_over() {
    if (is_game_over) return
    is_game_over = true
    document.getElementById("quiz_content").classList.add("hidden")

    const isNewRecord = save_highscore(max_rounds, score)

    const justUnlocked = unlock_pro_function()
    if (justUnlocked) {
        show_unlock_difficulty()
    }

    await maybe_open_account_prompt_on_game_over()

    const gameOverScreen = document.getElementById("game_over_screen")
    const finalScoreEl = document.getElementById("final_score")
    const maxPossibleEl = document.getElementById("max_possible_score")
    const recordBadge = document.getElementById("new_record_badge")
    const bestScoreText = document.getElementById("end_best_score")
    const correctVideosEl = document.getElementById("correct_videos_count")
    const totalVideosEl = document.getElementById("total_videos_played")
    const progressBar = document.getElementById("score_progress_bar")

    const maxPossible = max_rounds * 400
    if (finalScoreEl) finalScoreEl.innerText = score
    if (maxPossibleEl) maxPossibleEl.innerText = maxPossible
    if (bestScoreText) bestScoreText.innerText = get_highscore(max_rounds)
    if (correctVideosEl) correctVideosEl.innerText = correct_titles_count
    if (totalVideosEl) totalVideosEl.innerText = max_rounds

    // Animation de la barre de progression
    if (progressBar) {
        progressBar.style.width = "0"
        const percentage = maxPossible > 0 ? Math.min(100, Math.round((score / maxPossible) * 100)) : 100
        // Léger timeout pour laisser l'écran s'afficher avant de déclencher la transition CSS
        setTimeout(() => {
            progressBar.style.width = `${percentage}%`
        }, 100)
    }

    if (recordBadge) {
        if (isNewRecord) {
            recordBadge.classList.remove("hidden")
        } else {
            recordBadge.classList.add("hidden")
        }
    }

    update_highscore_display()
    gameOverScreen.classList.remove("hidden")
    if (score > score_by_lengths[max_rounds]["valid"]) sendResults()
}

/* --- GESTION DES HIGH SCORES (LOCAL STORAGE) --- */

function get_highscore_key(rounds, diff) {
    return `great_guess_highscore_${rounds}_${diff}`
}

function get_highscore(rounds, diff = current_difficulty) {
    return parseInt(localStorage.getItem(get_highscore_key(rounds, diff)) || "0", 10)
}

function save_highscore(rounds, highscore, diff = current_difficulty) {
    const current = get_highscore(rounds, diff)
    if (highscore > current) {
        localStorage.setItem(get_highscore_key(rounds, diff), highscore)
        return true
    }
    return false
}

function update_highscore_display() {
    const highscoreEl = document.getElementById("highscore_display")
    if (highscoreEl) {
        highscoreEl.innerText = get_highscore(max_rounds, current_difficulty)
    }
}

/* --- ANIMATION DES POINTS --- */

function animate_points(addedPoints) {
    const targetPoints = score + addedPoints
    const startPoints = score
    score = targetPoints

    const display = document.getElementById("points_display")
    const duration = 1000
    const startTime = performance.now()

    function step(now) {
        const elapsed = now - startTime
        const progress = Math.min(elapsed / duration, 1)
        const current = Math.round(startPoints + (targetPoints - startPoints) * (1 - (1 - progress) * (1 - progress)))

        if (display) display.innerText = `Points : ${current}`

        if (progress < 1) {
            requestAnimationFrame(step)
        }
    }

    requestAnimationFrame(step)
}

/* --- SUGGESTIONS --- */

function escape_title(str) {
    return str ? str.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/"/g, "&quot;").replace("\\","") : ""
}

function update_suggestions(query) {
    const suggestionsEl = document.getElementById("suggestions")
    if (!suggestionsEl || !difficulties[current_difficulty].suggestions) return

    const normQuery = normalize(query)
    if (normQuery.length === 0) {
        hide_suggestions()
        return
    }

    let matches = []
    searchCandidates.forEach(candidate => {
        const isMatch = candidate.searchTerms.some(term => term.includes(normQuery))
        if (isMatch) matches.push(candidate.display)
    })

    matches = [...new Set(matches)].slice(0, 6)

    if (matches.length === 0) {
        hide_suggestions()
        return
    }

    activeSuggestionIndex = -1
    suggestionsEl.innerHTML = matches.map((title, index) => `
        <div class="suggestion-item p-2 sm:p-2.5 hover:bg-primary/20 cursor-pointer font-medium text-xs sm:text-sm transition-colors border-b border-base-200 last:border-none flex items-center justify-between" 
            data-index="${index}"
            data-title="${escape_html(title)}">
            <span class="truncate mr-2">${escape_html(title)}</span>
            <span class="text-[10px] sm:text-xs text-base-content/40 italic flex items-center gap-1 shrink-0">
                <svg class="w-3 h-3 text-base-content/40 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
            </span>
        </div>
    `).join("")

    suggestionsEl.querySelectorAll(".suggestion-item").forEach((item) => {
        item.addEventListener("click", () => {
            select_suggestion(item.dataset.title ?? "")
        })
    })

    suggestionsEl.classList.remove("hidden")
}

function select_suggestion(title) {
    if (!is_game_started) return
    const input = document.getElementById("video_title")
    if (input) input.value = title
    hide_suggestions()
}

function hide_suggestions() {
    const suggestionsEl = document.getElementById("suggestions")
    if (!suggestionsEl) return
    suggestionsEl.classList.add("hidden")
    activeSuggestionIndex = -1
}

function update_active_suggestion(items) {
    items.forEach((item, idx) => {
        if (idx === activeSuggestionIndex) {
            item.classList.add("bg-primary", "text-primary-content")
            item.scrollIntoView({ block: "nearest" })
        } else {
            item.classList.remove("bg-primary", "text-primary-content")
        }
    })
}

function handle_title_keydown(e) {
    const suggestionsEl = document.getElementById("suggestions")
    const isVisible = suggestionsEl && !suggestionsEl.classList.contains("hidden")
    const items = suggestionsEl ? suggestionsEl.querySelectorAll(".suggestion-item") : []

    if (e.key === "ArrowDown" && isVisible && items.length > 0) {
        e.preventDefault()
        activeSuggestionIndex = (activeSuggestionIndex + 1) % items.length
        update_active_suggestion(items)
    } else if (e.key === "ArrowUp" && isVisible && items.length > 0) {
        e.preventDefault()
        activeSuggestionIndex = (activeSuggestionIndex - 1 + items.length) % items.length
        update_active_suggestion(items)
    } else if (e.key === "Enter") {
        if (isVisible && activeSuggestionIndex >= 0 && items[activeSuggestionIndex]) {
            e.preventDefault()
            items[activeSuggestionIndex].click()
        } else {
            hide_suggestions()
            submit_title()
        }
    } else if (e.key === "Escape") {
        hide_suggestions()
    }
}

/* --- GESTION DE LA BARRE LATÉRALE --- */

function toggle_sidebar() {
    const sidebar = document.getElementById("sidebar")
    if (!sidebar) return
    const refreshBtn = document.getElementById("refresh_videos")
    if (refreshBtn) refreshBtn.style.display = sidebar.classList.contains("collapsed") ? "inline-block" : "none"
    sidebar.classList.toggle("collapsed")
}

async function toggle_video_status(videoTitle) {
    if (window.background_load_promise) await window.background_load_promise
    if (is_game_started) return
    const currentSet = manualVideos[current_lang] || new Set()
    availableVideos = rawVideos.filter(v => {
        const subs = transcripts[v.title]
        const titleFR = anglais_francais[v.title] || v.title
        const titleEN = francais_anglais[v.title] || v.title
        return subs && Array.isArray(subs) && subs.length > 0 && (play_with_automatic || currentSet.has(v.title) || currentSet.has(titleFR) || currentSet.has(titleEN))
    })

    const activeCount = availableVideos.length - disabledVideos.size

    if (!disabledVideos.has(videoTitle)) {
        if (activeCount == 1) {
            alert("Il doit y avoir au moins une vidéo active pour jouer.")
            return
        }
        disabledVideos.add(videoTitle)
    } else {
        disabledVideos.delete(videoTitle)
    }

    refresh_active_pool()
    send_settings({removed:[...disabledVideos]})
}

function refresh_active_pool() {
    const currentSet = manualVideos[current_lang] || new Set()
    availableVideos = rawVideos.filter(v => {
        const subs = transcripts[v.title]
        const titleFR = anglais_francais[v.title] || v.title
        const titleEN = francais_anglais[v.title] || v.title
        return subs && Array.isArray(subs) && subs.length > 0 && (play_with_automatic || currentSet.has(v.title) || currentSet.has(titleFR) || currentSet.has(titleEN))
    })

    const activeVideos = availableVideos.filter(v => !disabledVideos.has(v.title))
    searchCandidates = build_search_candidates(activeVideos, manual_aliases, anglais_francais)

    const activeTranscripts = {}
    activeVideos.forEach(v => {
        if (transcripts[v.title]) {
            activeTranscripts[v.title] = transcripts[v.title]
        }
    })
    phrases = get_phrases(activeTranscripts)
    render_video_sidebar(availableVideos)
    new_question(false)
}

function render_video_sidebar() {
    const sidebarEl = document.getElementById("sidebar")
    const listContainer = document.getElementById("video_list")
    const countContainer = document.getElementById("video_count")

    if (!difficulties[current_difficulty].sidebar && is_game_started) {
        if (sidebarEl) sidebarEl.style.display = "none"
        return
    } else {
        if (sidebarEl) sidebarEl.style.display = ""
    }
    
    const currentSet = manualVideos[current_lang] || new Set()
    const isManualVideo = v => {
        const titleFR = anglais_francais[v.title] || v.title
        const titleEN = francais_anglais[v.title] || v.title
        return play_with_automatic || currentSet.has(v.title) || currentSet.has(titleFR) || currentSet.has(titleEN)
    }

    const activeVideos = availableVideos.filter(v => !disabledVideos.has(v.title) && isManualVideo(v))
    const inactiveVideos = availableVideos.filter(v => disabledVideos.has(v.title) && isManualVideo(v))

    if (countContainer) {
        countContainer.innerText = `${activeVideos.length}/${activeVideos.length+inactiveVideos.length}`
    }

    if (!listContainer) return

    const renderCard = (v, isDisabled) => {
        const titleFR = anglais_francais[v.title] || v.title;
        const safeTitle = escape_title(v.title);
        const safeTitleFRAttr = escape_html(titleFR);
        const isLastActive = !isDisabled && activeVideos.length === 1;
        const selectAttr = isDisabled ? "" : `data-select-title="${safeTitleFRAttr}"`;

        return `
            <div class="group relative flex items-center gap-3 p-2.5 rounded-xl transition-all ${isDisabled
                ? "bg-base-200/40 opacity-50 grayscale hover:opacity-80"
                : "hover:bg-base-200"
            }">
                <img src="./images/thumbs/${v.id}.jpg" 
                    loading="lazy" decoding="async" width="64" height="36"
                    class="w-20 aspect-video object-cover rounded-md shadow shrink-0 ${isDisabled ? "" : "cursor-pointer"}"
                    alt="${safeTitleFRAttr}"
                    ${selectAttr} />
                
                <div class="flex-1 min-w-0 ${isDisabled ? "" : "cursor-pointer"}" ${selectAttr}>
                    <p class="font-semibold text-sm truncate text-base-content" title="${safeTitleFRAttr}">${escape_html(titleFR)}</p>
                    <p class="text-xs text-base-content/60 font-mono flex items-center gap-1 mt-0.5">
                        <svg class="w-3.5 h-3.5 shrink-0 text-base-content/50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span>${seconds_to_hms(v.duration)}</span>
                    </p>
                </div>

                ${!is_game_started && !isLastActive ? `
                    <button onclick="toggle_video_status('${safeTitle}')" 
                            class="p-1 rounded-full transition-all shrink-0 ${isDisabled
                        ? "text-success hover:bg-success/20"
                        : "text-base-content/60 hover:text-error hover:bg-error/20"
                    }" 
                            title="${isDisabled ? 'Réintégrer cette vidéo' : 'Retirer cette vidéo'}">
                        ${isDisabled ? `
                            <svg class="w-5 h-5 block" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                <circle cx="12" cy="12" r="9"/>
                                <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v8m-4-4h8"
                                data-video=${v.title}/>
                            </svg>
                        ` : `
                            <svg class="w-5 h-5 block" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                <circle cx="12" cy="12" r="9"/>
                                <path stroke-linecap="round" stroke-linejoin="round" d="M8 8l8 8M16 8l-8 8"/>
                            </svg>
                        `}
                    </button>
                ` : ''}
            </div>
        `;
    };

    let html = activeVideos.map(v => renderCard(v, false)).join("");

    if (inactiveVideos.length > 0) {
        html += `
            <div class="pt-3 mt-3 border-t border-base-300">
                <p class="text-[11px] font-bold uppercase tracking-wider text-base-content/40 mb-2 px-1">
                    Vidéos masquées (${inactiveVideos.length})
                </p>
                <div class="space-y-2">
                    ${inactiveVideos.map(v => renderCard(v, true)).join("")}
                </div>
            </div>
        `;
    }

    listContainer.innerHTML = html;

    listContainer.querySelectorAll("[data-select-title]").forEach((el) => {
        el.addEventListener("click", () => {
            select_suggestion(el.dataset.selectTitle ?? "");
        });
    });
}

/* --- APERÇU DU TEMPS INTERPRÉTÉ --- */


function update_time_preview() {
    const preview = document.getElementById("time_preview")
    const text = document.getElementById("time_preview_text")
    const closeBtn = document.getElementById("time_preview_close")
    const timeInput = document.getElementById("time_input")
    const wrapper = document.getElementById("time_wrapper")
    if (!preview || !text || !timeInput) return

    const active = show_time_preview && wrapper && !wrapper.classList.contains("hidden")
    preview.classList.toggle("hidden", !active)

    const raw = timeInput.value.trim()
    if (!active || !raw) {
        text.innerHTML = ""
        if (closeBtn) closeBtn.classList.add("hidden")
        return
    }
    if (closeBtn) closeBtn.classList.remove("hidden")

    text.className = "text-base-content/70"
    const seconds = hms_to_seconds(raw)
    if (isNaN(seconds) || seconds < 0) {
        text.textContent = "Format non reconnu"
        return
    }

    let html = `<strong class="font-mono text-secondary">${seconds_to_hms(seconds,extended=true)}</strong>`

    // Avertissement si le temps dépasse la durée de la vidéo
    try {
        const expected_title = phrases[current_question[current_question.length >> 1]][0]
        const total = durations[ids[expected_title]]
        if (typeof total === "number" && seconds > total) {
            html += ` <span>(dépasse la durée de la vidéo)</span>`
        }
    } catch (e) {}

    text.innerHTML = html
}

function toggle_time_preview() {
    show_time_preview = !show_time_preview
    localStorage.setItem("great_guess_time_preview", show_time_preview)
    send_settings({time_preview:show_time_preview})
    const toggle = document.getElementById("time_preview_toggle")
    if (toggle) toggle.checked = show_time_preview
    update_time_preview()
}
function dismiss_time_preview() {
    if (show_time_preview) toggle_time_preview()
}

/* --- GESTION DE L'AIDE POUR LE TEMPS --- */

function toggle_time_help(event) {
    if (event) event.stopPropagation()
    const box = document.getElementById("time_help_box")
    if (box) box.classList.toggle("hidden")
}

/* --- GESTION DE LA LANGUE --- */

function change_language(newLang) {
    current_lang = newLang
    localStorage.setItem("great_guess_language", newLang)
    send_settings({"language":newLang})

    transcripts = transcriptsByLang[current_lang] || {}

    title_map = build_title_aliases(transcripts, manual_aliases)
    phrases = get_phrases(transcripts)

    const currentSet = manualVideos[newLang || current_lang] || new Set()
    availableVideos = rawVideos.filter(v => {
        const subs = transcripts[v.title]
        const titleFR = anglais_francais[v.title] || v.title
        const titleEN = francais_anglais[v.title] || v.title
        return subs && Array.isArray(subs) && subs.length > 0 && (play_with_automatic || currentSet.has(v.title) || currentSet.has(titleFR) || currentSet.has(titleEN))
    })

    searchCandidates = build_search_candidates(availableVideos, manual_aliases, anglais_francais)
    render_video_sidebar(availableVideos)

    reset_game()
}

function confirm_language_change(newLang) {
    const selectEl = document.getElementById("lang_select")

    if (is_game_started && !is_game_over) {
        const confirmChange = confirm(
            "Attention : Changer de langue réinitialisera votre partie en cours et vos points accumulés. Voulez-vous continuer ?"
        )
        if (!confirmChange) {
            if (selectEl) {
                selectEl.value = current_lang
                selectEl.disabled = true
                setTimeout(() => {
                    selectEl.disabled = false
                }, 50)
            }
            return
        }
    }

    change_language(newLang)
}

/* --- GESTION DU THÈME (CLAIR / SOMBRE) --- */

function init_theme() {
    const savedTheme = localStorage.getItem("great_guess_theme") || "dark"
    apply_theme(savedTheme||"dark",false)   
}

function apply_theme(theme,persist=true) {
    document.documentElement.setAttribute("data-theme", theme)
    if (theme) localStorage.setItem("great_guess_theme", theme)

    const sunIcon = document.getElementById("theme_icon_sun")
    const moonIcon = document.getElementById("theme_icon_moon")

    if (theme === "dark") {
        if (sunIcon) sunIcon.classList.remove("hidden")
        if (moonIcon) moonIcon.classList.add("hidden")
        document.getElementById("theme_toggle").checked = false
    } else {
        if (sunIcon) sunIcon.classList.add("hidden")
        if (moonIcon) moonIcon.classList.remove("hidden")
        document.getElementById("theme_toggle").checked = true
    }
}

function toggle_theme() {
    const currentTheme = document.documentElement.getAttribute("data-theme") || "dark"
    const newTheme = currentTheme === "dark" ? "light" : "dark"
    apply_theme(newTheme)
}

/* GESTION DES DIFFICULTÉS */

function update_difficulty_description() {
    const descEl = document.getElementById("difficulty_description")
    if (descEl && difficulties[current_difficulty]) {
        descEl.innerText = difficulties[current_difficulty].description
    }
}

function change_difficulty(new_difficulty) {
    if (difficulties[new_difficulty]) {
        current_difficulty = new_difficulty
        localStorage.setItem("great_guess_difficulty", current_difficulty)
        send_settings({difficulty:current_difficulty})
        update_difficulty_description()
        update_highscore_display()
        const currentSet = manualVideos[current_lang] || new Set()
        availableVideos = rawVideos.filter(v => {
            const subs = transcripts[v.title]
            const titleFR = anglais_francais[v.title] || v.title
            const titleEN = francais_anglais[v.title] || v.title
            return subs && Array.isArray(subs) && subs.length > 0 && 
                (play_with_automatic || currentSet.has(v.title) || currentSet.has(titleFR) || currentSet.has(titleEN))
        })
        render_video_sidebar(availableVideos)
        if (!difficulties[current_difficulty].suggestions) {
            hide_suggestions()
        }
        update_difficulty_badges()
        new_question()
        document.getElementById("lb_difficulty_select").value=current_difficulty
        load_leaderboard()
    }
}

function update_difficulty_options() {
    const select = document.getElementById("difficulty_select")
    if (!select) return

    let perfectOption = select.querySelector("option[value='perfect']")

    if (is_extra_difficulty_unlocked()) {
        if (!perfectOption) {
            perfectOption = document.createElement("option")
            perfectOption.value = "perfect"
            perfectOption.innerText = "Parfait"
            select.appendChild(perfectOption)
        }
    } else if (perfectOption) {
        perfectOption.remove()
    }
    select.value = current_difficulty
    update_difficulty_description()
}

function unlock_pro_function() {
    if (score >= score_by_lengths[max_rounds]["perfect"]) {
        const wasUnlocked = is_extra_difficulty_unlocked()
        localStorage.setItem("great_guess_unlocked", "true")
        if (wasUnlocked===false) send_settings({unlocked_perfect:true})
        return !wasUnlocked
    }
    return false
}

function is_extra_difficulty_unlocked() {
    return localStorage.getItem("great_guess_unlocked") === "true"
}

function toggle_blank() {
    allow_blank = !allow_blank
    localStorage.setItem("great_guess_blank", allow_blank)
    send_settings({allow_blank:allow_blank})
    refresh_active_pool()
}

function toggle_automatic() {
    play_with_automatic = !play_with_automatic
    localStorage.setItem("great_guess_automatic", play_with_automatic)
    send_settings({allow_automatic:play_with_automatic})
    refresh_active_pool()
}

async function handle_change_pseudo() {
    const input = document.getElementById("change_pseudo_input");
    const feedback = document.getElementById("change_pseudo_feedback");
    const btn = document.getElementById("btn_save_pseudo");
    const nextPseudo = input?.value.trim() ?? "";

    const setFeedback = (msg, isError = true) => {
        if (!feedback) return;
        feedback.textContent = msg;
        feedback.classList.toggle("text-error", isError);
        feedback.classList.toggle("text-success", !isError);
        feedback.classList.remove("hidden");
    };

    if (nextPseudo.length < 2 || nextPseudo.length > 32) {
        setFeedback("Le pseudo doit contenir entre 2 et 32 caractères.", true);
        return;
    }

    if (nextPseudo === pseudo) {
        setFeedback("C'est déjà votre pseudo actuel.", false);
        return;
    }

    if (btn) btn.disabled = true;
    try {
        const res = await fetch("https://thegreatguess.hrlupa0.workers.dev/change/settings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                secret_id: getId(),
                pseudo: nextPseudo,
            }),
        });
        if (!res.ok) {
            if (res.status===409){
                const errText = await res.text().catch(() => "Pseudo déjà utilisé.");
                setFeedback(errText, true);
                return;
            }
            else if (res.status===400){
                const errText = await res.text().catch(() => "Restrictions sur le pseudo invalides");
                setFeedback(errText, true);
                return;
            }
            else{
                setFeedback("Erreur inattendue",true)
                return
            }
        }
        pseudo = nextPseudo;
        setFeedback("Pseudo mis à jour.", false);
        sync_account_ui();
    } catch (err) {
        console.error("Error changing pseudo:", err);
        setFeedback("Impossible de contacter le serveur.", true);
    } finally {
        if (btn) btn.disabled = false;
    }
}

function update_difficulty_badges(difficulty = current_difficulty) {
    const quizBadge = document.getElementById('difficulty_badge_quiz');
    const endBadge = document.getElementById('end_difficulty_badge');

    if (!quizBadge || !endBadge) return;

    if (difficulty === 'normal') {
        quizBadge.classList.add('hidden');
        endBadge.classList.add('hidden');
        return;
    }

    let badgeHTML = '';

    switch (difficulty) {
        case 'hard':
            badgeHTML = `
                <span class="badge font-bold gap-1 px-3 py-2 text-xs uppercase tracking-wider bg-orange-500/15 text-orange-500 border-orange-500/30">
                    Difficile
                </span>`;
            break;

        case 'hardcore':
            badgeHTML = `
                <span class="badge badge-error font-bold gap-1 px-3 py-2 text-xs uppercase tracking-wider shadow-sm">
                    Hardcore
                </span>`;
            break;

        case 'perfect':
        case 'parfait':
            badgeHTML = `
                <span class="badge font-black gap-1 px-3 py-2 text-xs uppercase tracking-wider bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 text-amber-950 border-amber-300 shadow-md">
                    Parfait
                </span>`;
            break;
    }

    quizBadge.innerHTML = badgeHTML;
    quizBadge.classList.remove('hidden');

    endBadge.innerHTML = badgeHTML;
    endBadge.classList.remove('hidden');
}

/* Sending results */

function getId() {
    let id = localStorage.getItem("game_session_id");
    if (!id || id.length!==16) {
        id = crypto.randomUUID().replaceAll("-","").substring(0,16);
        localStorage.setItem("game_session_id", id);
    }
    return id;
}

async function sendResults() {
    const loggedin=is_logged_in()
    if (!send_stats && !loggedin) return
    totalquestions.forEach(question=>{
        delete question.raw_guessed_video;
    })
    let payload
    if (!loggedin){
        payload={
            score,
            removedcount: disabledVideos.size, //check if there's a way to cheat this number
            correct_titles: correct_titles_count,
            amount_rounds: max_rounds,
            questions: totalquestions,  
            difficulty: current_difficulty,
            language:current_lang,
            allow_blank
        }
    }
    else {
        payload={
            secret_id:getId(),
            score,
            removed:Array.from(disabledVideos),
            correct_titles: correct_titles_count,
            amount_rounds: max_rounds,
            questions: totalquestions,
            difficulty: current_difficulty,
            language: current_lang,
        }
    }
    try{
        const response= await fetch(`https://thegreatguess.hrlupa0.workers.dev/${loggedin?"":"no"}auth/send`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (response.status!==200){
            console.warn(`Something has gone wrong : Error ${response.status} (${response.statusText})`)
        }
    }
    catch (err){
        console.error("Error with result storage",err)
    }
}
async function send_settings(setting){
    if (!is_logged_in()) return
    try{
        const res=await fetch("https://thegreatguess.hrlupa0.workers.dev/change/settings",{
            method:"POST",
            headers:{"Content-Type": "application/json"},
            body: JSON.stringify({secret_id:getId(), ...setting})
        })
        if (!res.ok){
            console.log(res.statusText)
        }
    }
    catch (err){
        console.warn("Could not update settings")
    }
}

/* YouTube handling */

function onYouTubeIframeAPIReady() {
    if (window.YT && window.YT.Player) {
        ytPlayer = new YT.Player("ytPlayer", { events: { onReady: () => { youtube_api_ready = true; play_pending_video() } } })
    }
}
function ensure_youtube_api() {
    const frame = document.getElementById("ytPlayer")
    if (frame && !frame.getAttribute("src")) {
        frame.src = "https://www.youtube.com/embed/?enablejsapi=1"
    }
    if (youtube_requested) return
    youtube_requested = true

    const script = document.createElement("script")
    script.src = "https://www.youtube.com/iframe_api"
    script.async = true
    script.onerror = () => {
        youtube_requested = false
        youtube_api_ready = false
        if (frame) frame.removeAttribute("src")
        show_youtube_gate(true)
    }
    document.head.appendChild(script)
}

function load_youtube_player() {
    youtube_consent = true
    localStorage.setItem("great_guess_youtube_consent", "true")
    if (youtube_pending) youtube_pending.autoplay = true

    show_youtube_gate(false)

    if (youtube_api_ready && ytPlayer) {
        play_pending_video()
    } else {
        ensure_youtube_api()
    }
}
function show_youtube_gate(visible) {
    const gate = document.getElementById("youtube_gate")
    const frame = document.getElementById("ytPlayer")
    if (gate) gate.classList.toggle("hidden", !visible)
    if (frame) frame.classList.toggle("hidden", visible)
}

function play_pending_video() {
    if (!youtube_pending || !ytPlayer || typeof ytPlayer.cueVideoById !== "function") return
    const { videoId, startSeconds, autoplay } = youtube_pending
    youtube_pending = null
    try {
        if (autoplay && typeof ytPlayer.loadVideoById === "function") {
            ytPlayer.loadVideoById({ videoId: videoId, startSeconds: startSeconds })
        } else{
            ytPlayer.cueVideoById({ videoId: videoId, startSeconds: startSeconds })
        }
    } catch (err) {
        console.error("Error loading YouTube video:", err)
    }
}

function play_video(expected_title, startTime) {
    const videoId = ids[expected_title]
    if (!videoId) {
        console.warn(`Video ID not found for title: "${expected_title}"`)
        return
    }
    const validStartTime = (isNaN(startTime) || startTime < 0) ? 0 : Math.floor(startTime)

    const playerDiv = document.getElementById("video_player")
    if (playerDiv) {
        playerDiv.classList.remove("hidden")
        playerDiv.className = "flex justify-center w-full relative opacity-100 pointer-events-auto"
    }

    youtube_pending = { videoId, startSeconds: validStartTime, autoplay: false }

    if (!youtube_consent) {
        show_youtube_gate(true)
        return
    }

    show_youtube_gate(false)
    if (youtube_api_ready && ytPlayer) {
        play_pending_video()
    } else {
        ensure_youtube_api()
    }
}

function stop_video() {
    youtube_pending = null

    if (ytPlayer && typeof ytPlayer.stopVideo === "function") {
        try {
            ytPlayer.stopVideo()
        } catch (err) {
            console.warn("Could not stop YT player:", err)
        }
    }

    const frame = document.getElementById("ytPlayer")
    if (frame) frame.classList.add("hidden")

    const gate = document.getElementById("youtube_gate")
    if (gate) gate.classList.add("hidden")
}

/* Server interaction */

function toggle_send_stats() {
    send_stats = document.getElementById("send_stats_toggle").checked
    localStorage.setItem("great_guess_send_stats", send_stats)
    send_settings({allow_stats:send_stats})
}

function confirm_clear_local_data() {
    document.getElementById("clear_data_modal").showModal() // demande confirmation avant d'effacer
}

function clear_local_data() {
    const keepStatsRefusal = localStorage.getItem("great_guess_send_stats") === "false"
    const keys = []
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i))
    keys.forEach(key => {
        if (key.startsWith("great_guess_") || key === "time_helped_v2") localStorage.removeItem(key)
    })
    if (keepStatsRefusal) localStorage.setItem("great_guess_send_stats", "false")
    location.reload()
}
function confirm_delete_account(){
    document.getElementById("delete_account_modal").showModal()
}
async function delete_account(){
    await fetch("https://thegreatguess.hrlupa0.workers.dev/delete/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({"secret_id":getId()})
    });
    document.getElementById("delete_account_modal").close()
    document.getElementById("settings_modal").close()
    pseudo=undefined
    localStorage.setItem("great_guess_logged","false")
    localStorage.removeItem("great_guess_pseudo")
    sync_account_ui()
    document.getElementById("account_modal")?.close()
}

function reset_game_id_ui() {
    is_game_id_revealed = false;
    const valueEl = document.getElementById("game_id_value");
    const revealBtn = document.getElementById("game_id_reveal_btn");
    const feedbackEl = document.getElementById("game_id_feedback");

    if (valueEl) {
        valueEl.textContent = getId();
        valueEl.classList.add("blur-sm", "select-none");
        valueEl.classList.remove("select-all");
    }
    if (revealBtn) revealBtn.setAttribute("aria-pressed", "false");
    if (feedbackEl) {
        feedbackEl.textContent = "";
        feedbackEl.classList.add("hidden");
    }
}

function toggle_game_id_visibility() {
    is_game_id_revealed = !is_game_id_revealed;
    const valueEl = document.getElementById("game_id_value");
    const revealBtn = document.getElementById("game_id_reveal_btn");

    if (valueEl) {
        valueEl.textContent = getId();
        valueEl.classList.toggle("blur-sm", !is_game_id_revealed);
        valueEl.classList.toggle("select-none", !is_game_id_revealed);
        valueEl.classList.toggle("select-all", is_game_id_revealed);
    }
    if (revealBtn) revealBtn.setAttribute("aria-pressed", String(is_game_id_revealed));
}

async function copy_game_id() {
    const id = getId();
    const feedbackEl = document.getElementById("game_id_feedback");

    try {
        await navigator.clipboard.writeText(id);
        if (feedbackEl) {
            feedbackEl.textContent = "Code copié dans le presse-papiers.";
            feedbackEl.classList.remove("hidden");
        }
    } catch (err) {
        console.error("Failed to copy game_id:", err);
    }
}

function maybe_open_account_prompt_on_game_over() {
    const logged = is_logged_in()
    if (logged) return;

    const feedback = document.getElementById("prompt_account_feedback");
    const input = document.getElementById("prompt_pseudo_input");
    const connectFeedback=document.getElementById("connect_device_feedback")
    const connectInput=document.getElementById("connect_device_id_input")
    if (feedback) {
        feedback.textContent = "";
        feedback.classList.add("hidden");
    }
    if (input) {
        input.value = "";
    }
    if (connectFeedback) {
        connectFeedback.textContent = "";
        connectFeedback.classList.add("hidden");
    }
    if (connectInput) {
        connectInput.value = "";
    }

    const modal = document.getElementById("account_prompt_modal");
    if (!modal || typeof modal.showModal !== "function") return Promise.resolve();

    return new Promise((resolve) => {
        modal.addEventListener("close", resolve, { once: true });
        if (!modal.open) modal.showModal();
    });
}

async function handle_create_account_from_prompt() {
    const input = document.getElementById("prompt_pseudo_input");
    const feedback = document.getElementById("prompt_account_feedback");
    const btn = document.getElementById("btn_create_account_prompt");
    const pseudoattempt = input?.value.trim() ?? "";

    const setError = (msg) => {
        if (!feedback) return;
        feedback.textContent = msg;
        feedback.classList.remove("hidden");
    };

    if (pseudoattempt.length < 2 || pseudoattempt.length > 32) {
        setError("Le pseudo doit contenir entre 2 et 32 caractères.");
        return;
    }
    pseudo=pseudoattempt
    localStorage.setItem("great_guess_pseudo",pseudo)
    if (btn) btn.disabled = true;
    try {
        const res = await fetch("https://thegreatguess.hrlupa0.workers.dev/create/account", {
            method: "POST",
            headers: { "Content-Type": "application/json"},
            body: JSON.stringify({
                secret_id: getId(),
                pseudo,
                removed: [...disabledVideos],
                allow_stats: Boolean(document.getElementById("send_stats_toggle")?.checked ?? true),
                allow_automatic: Boolean(document.getElementById("play_automatic")?.checked ?? true),
                language: current_lang ?? "fr",
                allow_blank: Boolean(document.getElementById("allow_blank")?.checked ?? false),
                difficulty: current_difficulty ?? "normal",
                time_preview: show_time_preview,
                unlocked_perfect: localStorage.getItem("great_guess_unlocked")==="true"
            }),
        });
        if (!res.ok) {
            pseudo=undefined
            localStorage.removeItem("great_guess_pseudo")
            const errText = await res.text().catch(() => "Erreur lors de la création du compte.");
            setError(errText || "Erreur lors de la création du compte.");
            return;
        }
        localStorage.setItem("great_guess_logged","true")
        sync_account_ui()
        document.getElementById("account_prompt_modal")?.close();
    } catch (err){
        console.log(err)
        setError("Impossible de contacter le serveur.");
    } finally {
        if (btn) btn.disabled = false;
    }
}

function handle_discord_login() {
    return connectDiscord()
}

function buildDiscordAuthorizeUrl(state) {
    const url = new URL("https://discord.com/oauth2/authorize");
    url.searchParams.set("client_id", "1387378296701845534");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("redirect_uri", "https://thegreatguess.hrlupa0.workers.dev/discord/callback");
    url.searchParams.set("scope", "identify");
    url.searchParams.set("state", state);
    return url.toString();
}


async function connectDiscord() {
    try {
        const secretId = getId();
        if (!secretId) throw new Error("Missing secret_id");
        const res = await fetch(`https://thegreatguess.hrlupa0.workers.dev/discord/state?${new URLSearchParams({ secret_id: secretId })}`);
        if (!res.ok) throw new Error(`Failed to create Discord state (${res.status})`);
        const { state } = await res.json();
        if (!state) throw new Error("Missing state in response");
        sessionStorage.setItem("discord_oauth_state", state);
        location.href = buildDiscordAuthorizeUrl(state);
    } catch (err) {
        console.error(err);
    }
}
function handle_discord_redirect() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (p.get("discord") !== "success") return;
    history.replaceState(null, "", location.pathname + location.search);

    const expected = sessionStorage.getItem("discord_oauth_state");
    sessionStorage.removeItem("discord_oauth_state");
    if (!expected || p.get("state") !== expected) {
        console.error("Discord OAuth state mismatch");
        return;
    }
    localStorage.setItem("great_guess_logged", "true");
    if (p.get("pseudo")) pseudo = p.get("pseudo");
}

async function import_settings(){
    const logged=is_logged_in()
    if (logged){
        const res=await fetch(`https://thegreatguess.hrlupa0.workers.dev/settings?secret_id=${getId()}`)
        if (!res.ok) return ;
        const settings=await res.json()
        pseudo=settings.pseudo
        disabledVideos=new Set(settings.removed)
        render_video_sidebar()
        send_stats=settings.allow_stats
        play_with_automatic=settings.allow_automatic
        if (settings.language) current_lang=settings.language
        allow_blank=settings.allow_blank
        if (settings.difficulty) current_difficulty=settings.difficulty
        login_discord=settings.connected_discord
        localStorage.setItem("great_guess_logged","true")
        localStorage.setItem("great_guess_pseudo",pseudo)
        localStorage.setItem("great_guess_blank",allow_blank)
        localStorage.setItem("great_guess_send_stats",send_stats)
        localStorage.setItem("great_guess_automatic",play_with_automatic)
        localStorage.setItem("great_guess_language",current_lang)
        localStorage.setItem("great_guess_difficulty",current_difficulty)
        localStorage.setItem("great_guess_unlocked",settings.unlocked_perfect===1?true:false)
        update_difficulty_options()
        if (login_discord===true) document.getElementById("btn_discord_login_account")?.classList.add("hidden")
    }
    else{
        disabledByDefault.forEach(title => {
            disabledVideos.add(title);
        });
    }
}

/* --- CHARGEMENT RAPIDE & LAZY LOADING --- */

function get_first_random_file(fileList, durations) {
    const weightedFiles = fileList.map(filename => {
        const videoId = filename.replace(".json", "")
        const weight = durations[videoId] || 0
        return { filename, weight }
    })

    const totalWeight = weightedFiles.reduce((sum, f) => sum + f.weight, 0)
    let randomWeight = Math.random() * totalWeight

    for (const item of weightedFiles) {
        if (randomWeight < item.weight) {
            return item.filename
        }
        randomWeight -= item.weight
    }

    return fileList[0] || ""
}

function transition_high_scores() {
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (/^great_guess_highscore_\d*$/.test(key)) {
            const rounds = key.replace("great_guess_highscore_", "")
            save_highscore(rounds, localStorage.getItem(key))
            localStorage.removeItem(key)
        }
    }
}

async function first_load() {
    const titleInput = document.getElementById("video_title")
    if (titleInput) titleInput.focus()

    let resolveBg
    window.background_load_promise = new Promise(res => { resolveBg = res })

    const refreshBtn = document.getElementById('refresh_videos');
    const icon = refreshBtn ? refreshBtn.querySelector('svg') : null;
    if (refreshBtn) refreshBtn.disabled = true;
    if (icon) icon.classList.add('animate-spin');

    try {
        const langConfig = LANG_CONFIG[current_lang] || LANG_CONFIG["fr"]
        const folder = langConfig.folders[0]

        const [videosRes, statiquesRes, stateRes, indexRes] = await Promise.all([
            fetch("./data_videos/videos.json"),
            fetch("./data_videos/statiques.json"),
            fetch("./data_videos/transcripts/current_state.json"),
            fetch(`./data_videos/transcripts/${folder}/index.json`)
        ])

        rawVideos = await videosRes.json()
        const statiques = await statiquesRes.json()
        const stateData = await stateRes.json()
        const fileList = await indexRes.json()

        francais_anglais = statiques.francais_anglais || {}
        manual_aliases = statiques.manual_aliases || {}
        anglais_francais = {}
        for (const [fr, en] of Object.entries(francais_anglais)) { anglais_francais[en] = fr }
        durations = {}
        ids = {}
        rawVideos.forEach(v => {
            durations[v.id] = v.duration
            ids[v.title] = v.id
            if (anglais_francais[v.title]) ids[anglais_francais[v.title]] = v.id
            if (francais_anglais[v.title]) ids[francais_anglais[v.title]] = v.id
        })

        manualVideos["fr"]=new Set(stateData.French.manual)
        manualVideos["en"]=new Set(stateData.English.manual)

        const shortcut_to_extended = { "en": "English", "fr": "French" }
        const langState = stateData[shortcut_to_extended[current_lang]] || { manual: [], automatic: [] }
        const validTitles = new Set([...langState.manual, ...langState.automatic])
        const currentSet = manualVideos[current_lang] || new Set()
        availableVideos = rawVideos.filter(v => {
            const titleFR = anglais_francais[v.title] || v.title
            const titleEN = francais_anglais[v.title] || v.title
            return (validTitles.has(v.title) || validTitles.has(titleFR) || validTitles.has(titleEN)) && (play_with_automatic || currentSet.has(v.title) || currentSet.has(titleFR) || currentSet.has(titleEN))
        })
        const activeVideos = availableVideos.filter(v => !disabledVideos.has(v.title))
        render_video_sidebar(availableVideos)
        searchCandidates = build_search_candidates(activeVideos, manual_aliases, anglais_francais)
        const activeIds = new Set(activeVideos.map(v => v.id))
        const validFileList = fileList.filter(file => activeIds.has(file.replace(".json", "")))
        const randomFile = get_first_random_file(validFileList, durations)
        const transcriptRes = await fetch(`./data_videos/transcripts/${folder}/${randomFile}`)
        const transcriptData = await transcriptRes.json()

        let initialTranscripts = {}
        for (const [titleKey, subs] of Object.entries(transcriptData)) {
            if (!Array.isArray(subs)) continue
            const canonicalTitle = francais_anglais[titleKey] || titleKey
            initialTranscripts[canonicalTitle] = subs.map(sub => ({
                text: sub.text || sub.content || "",
                start: parseFloat(sub.start ?? sub.start_time ?? 0),
                duration: parseFloat(sub.duration ?? sub.dur ?? 2.0)
            })).filter(sub => sub.text.trim().length > 0)
        }

        transcripts = initialTranscripts
        title_map = build_title_aliases(transcripts, manual_aliases)
        phrases = get_phrases(transcripts)

        if (!window.current_quote_signature) {
            const savedText = titleInput ? titleInput.value : ""

            new_question()

            if (titleInput) {
                if (savedText) {
                    titleInput.value = savedText
                    update_suggestions(savedText)
                }
                setTimeout(() => titleInput.focus(), 100)
            }
        }

        load_data_background().finally(() => {
            resolveBg()
            window.background_load_promise = null
            if (refreshBtn) refreshBtn.disabled = false
            if (icon) icon.classList.remove('animate-spin')
        })
    } catch (error) {
        console.error("Erreur first_load :", error)
        resolveBg()
        window.background_load_promise = null
        if (refreshBtn) refreshBtn.disabled = false;
        if (icon) icon.classList.remove('animate-spin')
    }
}

function open_settings_modal() {
    update_difficulty_options()
    const modal = document.getElementById("settings_modal");
    if (modal) modal.showModal();
}

function open_summary_modal() {
    const listContainer = document.getElementById("summary_list")
    const modal = document.getElementById("summary_modal")
    if (!listContainer || !modal) return

    if (totalquestions.length === 0) {
        listContainer.innerHTML = `<p class="text-center text-base-content/60 py-8">Aucune donnée disponible pour cette partie.</p>`
    } else {
        let summaryHtml = ""

        totalquestions.forEach((q, index) => {
            const titleSuccess = q.guessed_video && normalize(q.guessed_video) === normalize(q.real_video)

            const realVideoId = ids[q.real_video]
            const guessedVideoId = q.guessed_video ? ids[q.guessed_video] : null

            const realThumbHtml = realVideoId
                ? `<img src="./images/thumbs/${realVideoId}.jpg" loading="lazy" decoding="async" width="64" height="44" class="w-16 h-11 object-cover rounded-md shadow shrink-0" alt="${q.real_video}" />`
                : `<div class="w-16 h-11 rounded-md bg-base-300/50 flex items-center justify-center shrink-0 text-xs text-base-content/40">N/A</div>`

            const guessedThumbHtml = guessedVideoId
                ? `<img src="./images/thumbs/${guessedVideoId}.jpg" loading="lazy" decoding="async" width="64" height="44" class="w-16 h-11 object-cover rounded-md shadow shrink-0" alt="${q.guessed_video}" />`
                : `<div class="w-16 h-11 rounded-md bg-base-300/50 flex items-center justify-center shrink-0 text-xs text-base-content/40">N/A</div>`

            summaryHtml += `
                <div data-round="${index}"class="bg-base-200/60 p-4 rounded-xl border border-base-300 space-y-3">
                    <div class="flex items-center justify-between border-b border-base-300/50 pb-2">
                        <span class="font-bold text-sm text-primary">Manche ${index + 1}</span>
                        <span class="badge ${q.score > 0 ? 'badge-success' : 'badge-ghost'} font-bold">
                            +${q.score} points
                        </span>
                    </div>

                    <p class="text-xs sm:text-sm italic text-base-content/80 font-literata">« ${q.phrase} »</p>

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        <div class="flex items-start gap-2.5 p-2 rounded-lg bg-base-100/50 border border-base-300/40">
                            ${guessedThumbHtml}
                            <div class="min-w-0 flex-1">
                                <p class="text-[10px] text-base-content/60 uppercase font-semibold">Titre deviné</p>
                                <p class="text-xs font-bold leading-snug break-words ${titleSuccess ? 'text-success' : (q.guessed_video ? 'text-error' : 'text-base-content/40')}">
                                    ${q.guessed_video ? q.guessed_video : 'Aucune réponse'}
                                </p>
                                ${q.guessed_time !== null ? `
                                    <p class="text-[11px] font-mono text-base-content/60 mt-1">Estimé : ${seconds_to_hms(q.guessed_time)}</p>
                                ` : ''}
                            </div>
                        </div>

                        <div class="flex items-start gap-2.5 p-2 rounded-lg bg-base-100/50 border border-base-300/40">
                            ${realThumbHtml}
                            <div class="min-w-0 flex-1">
                                <p class="text-[10px] text-base-content/60 uppercase font-semibold">Vraie vidéo</p>
                                <p class="text-xs font-bold leading-snug break-words text-base-content">${q.real_video}</p>
                                <p class="text-[11px] font-mono text-base-content/60 mt-1">Moment : ${seconds_to_hms(q.real_time)}</p>
                            </div>
                        </div>
                    </div>
                    ${summary_detailed ? build_score_chart(q) : ""}
                </div>
            `
        })

        listContainer.innerHTML = summaryHtml
    }
    const detailedToggle = document.getElementById("summary_detailed_toggle")
    if (detailedToggle) detailedToggle.checked = summary_detailed
    if (!modal.open) modal.showModal()
}
function toggle_summary_detailed() {
    const list = document.getElementById("summary_list")

    // Mémorise la manche la plus visible dans la liste et sa position
    let anchorRound = null
    let anchorOffset = 0
    if (list) {
        const listRect = list.getBoundingClientRect()
        let bestVisible = 0
        for (const card of list.querySelectorAll("[data-round]")) {
            const rect = card.getBoundingClientRect()
            if (rect.top > listRect.bottom) break
            const visible = Math.min(rect.bottom, listRect.bottom) - Math.max(rect.top, listRect.top)
            if (visible > bestVisible) {
                bestVisible = visible
                anchorRound = card.dataset.round
                anchorOffset = rect.top - listRect.top
            }
        }
    }

    summary_detailed = document.getElementById("summary_detailed_toggle").checked
    open_summary_modal()

    // Remet cette même manche à la même position (entièrement visible si elle tient dans la liste)
    if (list && anchorRound !== null) {
        const card = list.querySelector(`[data-round="${anchorRound}"]`)
        if (card) {
            const listH = list.clientHeight
            const lower = Math.min(0, listH - card.offsetHeight)
            const upper = listH - 40
            const offset = Math.min(Math.max(anchorOffset, lower), upper)
            list.scrollTop += card.getBoundingClientRect().top - list.getBoundingClientRect().top - offset
        }
    }
}

function show_home() {
    const home_screen=document.getElementById("home_screen")
    const game_screen=document.getElementById("game_screen")
    if (home_screen){
        home_screen.classList.remove("hidden")
    }
    if (game_screen){
        game_screen.classList.add("hidden")
    }
    is_game_started = false
    const refreshBtn = document.getElementById("refresh_videos")
    const settingsBtn = document.getElementById('settings_btn_header')
    if (settingsBtn) settingsBtn.classList.remove('hidden');
    if (refreshBtn) refreshBtn.style.display = "inline"
    if (availableVideos) render_video_sidebar(availableVideos)
    load_leaderboard()
}
function start_game(){
    const home_screen=document.getElementById("home_screen")
    const game_screen=document.getElementById("game_screen")
    const video_title=document.getElementById("video_title")
    if (home_screen){
        home_screen.classList.add("hidden")
    }
    if (game_screen){
        game_screen.classList.remove("hidden")
    }
    is_game_started = true
    const refreshBtn = document.getElementById("refresh_videos")
    const settingsBtn = document.getElementById('settings_btn_header')
    if (settingsBtn) settingsBtn.classList.add('hidden');
    if (refreshBtn) refreshBtn.style.display = "none"
    render_video_sidebar(availableVideos)
    if (video_title){
        video_title.focus()
    }
}
function confirm_go_home(){
    if (is_game_started && !is_game_over && score!==0){
        document.getElementById("go_home_warning_modal")?.showModal()
    }
    else {
        go_home()
    }
}
function go_home(){
    document.getElementById("go_home_warning_modal")?.close()
    reset_game()
    show_home()
}

async function load_leaderboard(){
    const lb_amount_rounds=document.getElementById("lb_round_select").value
    const lb_difficulty=document.getElementById("lb_difficulty_select").value
    const leaderboard_body=document.getElementById("leaderboard_body")
    const my_request=++leaderboard_request_id
    document.getElementById("leaderboard_body").innerHTML=""
    const leaderboard_status=document.getElementById("leaderboard_status")
    leaderboard_status.classList.remove("hidden")
    leaderboard_status.innerText="Chargement..."
    try{
        const leaderboard_response=await fetch(`https://thegreatguess.hrlupa0.workers.dev/leaderboard?difficulty=${lb_difficulty}&round_amount=${lb_amount_rounds}`)
        if (!leaderboard_response.ok){
            leaderboard_status.innerText="Impossible de charger le classement."
        }
        leaderboard_entries=await leaderboard_response.json()
        if (leaderboard_entries){
            leaderboard_status.classList.add("hidden")
            leaderboard_body.innerHTML = render_leaderboard_rows(leaderboard_entries, pseudo)
        }
        else{
            leaderboard_status.innerText="Aucun score pour l'instant."
        }
        if (my_request !== leaderboard_request_id) return
    }
    catch (err){
        leaderboard_status.innerText="Impossible de charger le classement."
    }
}
function open_account(){
    if (is_logged_in()){
        reset_game_id_ui()
        const account_modal = document.getElementById("account_modal");
        if (account_modal) account_modal.showModal();
    }
    else{
        const connectInput = document.getElementById("connect_device_id_input");
        const pseudoInput = document.getElementById("prompt_pseudo_input");
        const connectFeedback = document.getElementById("connect_device_feedback");
        const pseudoFeedback = document.getElementById("prompt_account_feedback");

        if (connectInput) connectInput.value = "";
        if (pseudoInput) pseudoInput.value = "";
        if (connectFeedback) {
            connectFeedback.textContent = "";
            connectFeedback.classList.add("hidden");
        }
        if (pseudoFeedback) {
            pseudoFeedback.textContent = "";
            pseudoFeedback.classList.add("hidden");
        }
        document.getElementById("account_prompt_modal").showModal()
    }
}
function sync_account_ui(){
    const logged=is_logged_in()
    const account_btn_label=document.getElementById("account_btn_label")
    const account_delete_block=document.getElementById("account_delete_block")
    const disconnect_block=document.getElementById("disconnect_block")
    const local_data_block=document.getElementById("local_data_block")
    const change_pseudo_input=document.getElementById("change_pseudo_input")
    const anonymous_stats_block=document.getElementById("anonymous_stats_block")
    if (logged){
        if (account_btn_label) account_btn_label.textContent=pseudo
        if (account_delete_block) account_delete_block.classList.remove("hidden")
        if (disconnect_block) disconnect_block.classList.remove("hidden")
        if (local_data_block) local_data_block.classList.add("hidden")
        if (anonymous_stats_block) anonymous_stats_block.classList.remove("hidden")
        if (change_pseudo_input) change_pseudo_input.placeholder=pseudo
    }
    else{
        if (account_btn_label) account_btn_label.textContent="Se connecter"
        if (account_delete_block) account_delete_block.classList.add("hidden")
        if (disconnect_block) disconnect_block.classList.add("hidden")
        if (anonymous_stats_block) anonymous_stats_block.classList.add("hidden")
        if (local_data_block) local_data_block.classList.remove("hidden")
        reset_game_id_ui()
    }
    const leaderboardrows = document.querySelectorAll("#leaderboard_body tr[data-pseudo]");
    leaderboardrows.forEach((row) => {
        const isMe = logged && row.dataset.pseudo === pseudo;
        row.classList.toggle("bg-primary/10", isMe);
        row.classList.toggle("font-bold", isMe);
    });
}

async function handle_connect_with_device_id(){
    const connect_device_id_input=document.getElementById("connect_device_id_input")
    const feedback = document.getElementById("connect_device_feedback")
    const btn = document.getElementById("btn_connect_device_id")
    if (!connect_device_id_input) return
    const foreign_id=connect_device_id_input.value
    const setFeedback=(msg,isError=true)=>{
        if (!feedback) return
        feedback.textContent=msg
        feedback.classList.toggle("text-error", isError)
        feedback.classList.toggle("text-success", !isError)
        feedback.classList.remove("hidden")
    }
    if (foreign_id.length!==16){
        setFeedback("Le code de connexion doit contenir exactement 16 caractères.")
    }
    if (btn) btn.disabled=true
    try{
        const res=await fetch("https://thegreatguess.hrlupa0.workers.dev/connect/account", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({secret_id:getId(),foreign_secret_id:foreign_id})
        });
        if (!res.ok){
            console.warn("Could not connect to the account : ",res.statusText)
            setFeedback("Le code de connexion est invalide")
            return
        }
        localStorage.setItem("great_guess_logged",true)
        await import_settings()
        sync_account_ui()
        update_settings_ui()
        setFeedback("Connexion réussie",false)
        connect_device_id_input.value=""
        document.getElementById("account_prompt_modal")?.close();
    }
    catch (err){
        setFeedback("Impossible de contacter le serveur.")
    }
    finally{
        if (btn) btn.disabled=false
    }
}

function escape_html(str) {
    return String(str ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;")
}

function render_leaderboard_rows(entries, my_pseudo) {
    return entries.map((entry, i) => {
        const is_me = Boolean(my_pseudo) && entry.pseudo === my_pseudo;
        const has_removed = Array.isArray(entry.removed) && entry.removed.length > 0;
        const safePseudo = escape_html(entry.pseudo);
        const safeScore = Number(entry.score);

        const removedHelpBtn = has_removed
            ? `<button type="button"
                    onclick="show_removed_videos(${i})"
                    class="inline-flex items-center justify-center w-5 h-5 rounded-full border border-base-content/30 bg-base-200/60 text-base-content/70 opacity-55 hover:opacity-100 hover:bg-base-300/80 transition-all text-[11px] font-bold shrink-0 cursor-pointer p-0"
                    title="Voir les vidéos retirées"
                    aria-label="Voir les vidéos retirées par ${safePseudo}">
                <span class="flex items-center justify-center w-full h-full leading-none translate-y-[0.5px]">${entry.removed.length}</span>
            </button>`
            : "";

        return `
            <tr data-pseudo="${safePseudo}" class="${is_me ? "bg-primary/10 font-bold" : ""}">
                <td>${i + 1}</td>
                <td><span>${safePseudo}</span></td>
                <td class="text-right font-mono">
                    <div class="inline-flex items-center justify-end gap-2">
                        ${removedHelpBtn}
                        <span>${safeScore}</span>
                    </div>
                </td>
            </tr>`;
    }).join("");
}

function show_removed_videos(index) {
    const entry = leaderboard_entries[index];
    if (!entry) return;
    const removed_videos_title = document.getElementById("removed_videos_title");
    if (removed_videos_title) {
        removed_videos_title.textContent = `Vidéos retirées par ${entry.pseudo}`;
    }
    const removed_videos_list = document.getElementById("removed_videos_list");
    if (removed_videos_list) {
        removed_videos_list.innerHTML = render_removed_videos_list(entry.removed);
    }
    const removed_videos_modal = document.getElementById("removed_videos_modal");
    removed_videos_modal.showModal();
}

function get_video_thumb_id(title) {
    if (!title) return null;
    if (ids?.[title]) return ids[title];
    const enTitle = francais_anglais?.[title];
    if (enTitle && ids?.[enTitle]) return ids[enTitle];
    const frTitle = anglais_francais?.[title];
    if (frTitle && ids?.[frTitle]) return ids[frTitle];
    return null;
}
function render_removed_videos_list(removed) {
    if (!Array.isArray(removed) || removed.length === 0) {
        return `<p class="text-sm text-base-content/60 italic py-2">Aucune vidéo retirée.</p>`;
    }

    return removed.map(rawTitle => {
        const displayTitle = anglais_francais?.[rawTitle] || rawTitle;
        const safeTitle = escape_html(displayTitle);
        const videoId = get_video_thumb_id(rawTitle);

        const thumbHtml = videoId
            ? `<img src="./images/thumbs/${escape_html(videoId)}.jpg" loading="lazy" decoding="async" width="64" height="36" class="w-16 aspect-video object-cover rounded-md shadow-sm shrink-0" alt="${safeTitle}" />`
            : `<div class="w-16 aspect-video rounded-md bg-base-200 flex items-center justify-center shrink-0 text-[10px] text-base-content/40">N/A</div>`;

        return `
            <div class="flex items-center gap-3 py-2.5 first:pt-1 last:pb-1">
                ${thumbHtml}
                <span class="text-sm font-medium leading-snug text-base-content">${safeTitle}</span>
            </div>`;
    }).join("");
}

async function disconnect_account(){
    await fetch("https://thegreatguess.hrlupa0.workers.dev/disconnect/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({"secret_id":getId()})
    });
    localStorage.setItem("great_guess_logged","false")
    localStorage.removeItem("great_guess_pseudo")
    document.getElementById("btn_discord_login_account").classList.remove("hidden")
    pseudo=undefined
    sync_account_ui()
    document.getElementById("account_modal")?.close()
}

// Imported function
function build_score_chart(q) {
    // Pas d'estimation de temps pour cette manche (mauvais titre, etc.)
    if (q.guessed_time == null || q.real_time == null || !q.video_duration) return ""

    const D = q.video_duration
    const W = 400, H = 200
    const m = { l: 34, r: 12, t: 22, b: 26 } // t élargi pour laisser la place à l'étiquette de points
    const pw = W - m.l - m.r
    const ph = H - m.t - m.b
    const x = t => m.l + (t / D) * pw
    const y = s => m.t + ph - (s / 200) * ph
    const f = n => n.toFixed(1)

    // Courbe : points (flottants, donc lisses) obtenus selon le moment estimé
    const N = 200
    let line = ""
    for (let i = 0; i <= N; i++) {
        const t = D * i / N
        line += `${i ? "L" : "M"}${f(x(t))} ${f(y(score_guess_quadratic(t, q.real_time, D)))} `
    }
    const area = `${line}L${f(x(D))} ${f(y(0))} L${f(x(0))} ${f(y(0))} Z`

    // Position du joueur (ramenée dans la vidéo pour l'affichage)
    const guess = Math.min(Math.max(q.guessed_time, 0), D)
    const rawScore = score_guess_quadratic(q.guessed_time, q.real_time, D) // pour placer le point sur la courbe
    const earned = Math.round(rawScore)                                    // ce que le joueur a réellement gagné
    const gx = x(guess)
    const gy = y(rawScore)

    // Étiquette de points : on cherche un emplacement près du point qui ne chevauche pas la courbe.
    // Ordre d'essai : en haut du côté où la courbe descend, en haut de l'autre côté, puis en bas,
    // en s'éloignant progressivement du point si nécessaire.
    const labelText = `+${earned} pts`
    const labelW = labelText.length * 5.5 + 2
    const labelH = 11
    const curveY = px => y(score_guess_quadratic(((px - m.l) / pw) * D, q.real_time, D))
    const preferred = guess < q.real_time ? -1 : 1
    let label = null
    search: for (const dy of [5, 16, 28, 40]) {
        for (const vert of [-1, 1]) {
            for (const side of [preferred, -preferred]) {
                const x0 = side === 1 ? gx + 7 : gx - 7 - labelW
                const y0 = vert === -1 ? gy - dy - labelH : gy + dy
                if (x0 < m.l || x0 + labelW > W || y0 < 2 || y0 + labelH > m.t + ph - 1) continue // sort du graphique
                let clear = true
                for (let k = 0; k <= 8 && clear; k++) {
                    const cy = curveY(x0 + (labelW * k) / 8)
                    if (cy > y0 - 2 && cy < y0 + labelH + 2) clear = false // touche la courbe
                }
                if (clear) { label = { side, x0, y0 }; break search }
            }
        }
    }
    if (!label) {
        // Dernier recours : dans la marge du haut, au-dessus de la ligne du joueur (toujours libre,
        // car la courbe ne dépasse jamais 200 points)
        label = { side: 0, x0: Math.min(Math.max(gx - labelW / 2, m.l), W - labelW), y0: 3 }
    }
    const labelAnchor = label.side === 1 ? "start" : label.side === -1 ? "end" : "middle"
    const labelX = label.side === 1 ? label.x0 : label.side === -1 ? label.x0 + labelW : label.x0 + labelW / 2 // label.x0+labelW*(((-label.side)+1)/2)
    const labelY = label.y0 + 9

    // Masque : efface légèrement la grille et la ligne verte derrière l'étiquette pour qu'elle reste lisible
    const maskId = "lbl" + Math.random().toString(36).slice(2, 8)

    const yGrid = [0, 100, 200].map(v => `
        <line x1="${m.l}" x2="${W - m.r}" y1="${f(y(v))}" y2="${f(y(v))}" stroke="currentColor" stroke-opacity="0.15" />
        <text x="${m.l - 6}" y="${f(y(v) + 3.5)}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity="0.6">${v}</text>`).join("")

    const xTicks = [0, 1, 2, 3, 4].map(i => {
        const anchor = i === 4 ? "end" : "middle"
        return `<text x="${f(m.l + (pw * i) / 4)}" y="${H - 8}" text-anchor="${anchor}" font-size="10" fill="currentColor" fill-opacity="0.6">${seconds_to_hms(D * i / 4)}</text>`
    }).join("")

    return `
        <div class="pt-2 space-y-1">
            <p class="text-[10px] text-base-content/60 uppercase font-semibold">Points selon le moment estimé</p>
            <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto max-w-lg mx-auto block text-base-content" role="img" aria-label="Points possibles selon le moment estimé">
                <defs>
                    <mask id="${maskId}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">
                        <rect x="0" y="0" width="${W}" height="${H}" fill="white" />
                    </mask>
                </defs>
                <g mask="url(#${maskId})">${yGrid}</g>
                ${xTicks}
                <g class="text-primary">
                    <path d="${area}" fill="currentColor" fill-opacity="0.15" />
                    <path d="${line}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
                </g>
                <g class="text-success" mask="url(#${maskId})">
                    <line x1="${f(x(q.real_time))}" x2="${f(x(q.real_time))}" y1="${m.t}" y2="${m.t + ph}" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 3" />
                </g>
                <g class="text-secondary">
                    <line x1="${f(gx)}" x2="${f(gx)}" y1="${m.t}" y2="${m.t + ph}" stroke="currentColor" stroke-width="2" />
                    <circle cx="${f(gx)}" cy="${f(gy)}" r="4" fill="currentColor" />
                    <text x="${f(labelX)}" y="${f(labelY)}" text-anchor="${labelAnchor}" font-size="11" font-weight="700" fill="currentColor">${labelText}</text>
                </g>
            </svg>
            <div class="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-base-content/70">
                <span><span class="text-primary">●</span> Points possibles</span>
                <span><span class="text-success">●</span> Moment exact : <strong>${seconds_to_hms(q.real_time)}</strong></span>
                <span><span class="text-secondary">●</span> Votre estimation : <strong>${seconds_to_hms(q.guessed_time)}</strong></span>
            </div>
        </div>
    `
}

function update_settings_ui(){
    const lang_select=document.getElementById("lang_select")
    if (current_lang) lang_select.value=current_lang

    const round_select=document.getElementById("round_select")
    if (max_rounds) round_select.value=max_rounds

    const theme_toggle = document.getElementById("theme_toggle")
    if (document.documentElement.getAttribute("data-theme")) theme_toggle.checked = document.documentElement.getAttribute("data-theme")!=="dark"

    const allowBlankToggle = document.getElementById("allow_blank")
    if (allowBlankToggle) allowBlankToggle.checked = allow_blank

    const playAutomaticToggle = document.getElementById("play_automatic")
    if (playAutomaticToggle) playAutomaticToggle.checked = play_with_automatic

    const timePreviewToggle = document.getElementById("time_preview_toggle")
    if (timePreviewToggle) timePreviewToggle.checked = show_time_preview

    const difficulty_select=document.getElementById("difficulty_select")
    if (current_difficulty) difficulty_select.value=current_difficulty

    const sendStatsToggle = document.getElementById("send_stats_toggle")
    if (sendStatsToggle) sendStatsToggle.checked = send_stats
}

async function init_website() {
    current_lang = localStorage.getItem("great_guess_language") || document.getElementById("lang_select").value
    document.getElementById("lang_select").value = current_lang
    getId()
    handle_discord_redirect()
    transition_high_scores()
    update_difficulty_options()
    init_theme()
    update_highscore_display()
    update_round_display()
    update_difficulty_badges()
    try{
        import_settings().finally(()=>{
            document.getElementById("lb_round_select").value=max_rounds || 15
            document.getElementById("lb_difficulty_select").value=current_difficulty
            sync_account_ui()
            update_settings_ui()
            show_home()
            first_load()
        })
    }
    catch (err){
        console.err("Could not import settings : ",err.statusText)
    }
    const titleInput = document.getElementById("video_title")
    const timeInput = document.getElementById("time_input")
    const pseudoInput=document.getElementById("prompt_pseudo_input")
    const change_pseudo_input=document.getElementById("change_pseudo_input")
    const connect_device_id_input=document.getElementById("connect_device_id_input")

    if (titleInput) {
        titleInput.addEventListener("input", (e) => update_suggestions(e.target.value))
        titleInput.addEventListener("keydown", handle_title_keydown)
        titleInput.addEventListener("focus", function () {
            setTimeout(() => this.select(), 0);
        })
    }

    if (timeInput) {
        timeInput.addEventListener("input", () => {
            timeInput.classList.remove("input-error")
            update_time_preview()
        })
        timeInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") submit_time()
        })
    }

    if (pseudoInput){
        pseudoInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) {
            e.preventDefault();
            handle_create_account_from_prompt();
        }
    })}

    if (change_pseudo_input){
        change_pseudo_input.addEventListener("keydown", (e)=>{
            if (e.key==="Enter" && !e.isComposing) {
                e.preventDefault();
                handle_change_pseudo()
            }
        })
    }
    if (connect_device_id_input){
        connect_device_id_input.addEventListener("keydown",(e)=>{
            if (e.key==="Enter" && !e.isComposing){
                e.preventDefault()
                handle_connect_with_device_id()
            }
        })
    }

    document.getElementById("refresh_videos")?.addEventListener("click", () => {
        if (is_game_started || window.background_load_promise) return;
        disabledVideos.clear();
        disabledByDefault.forEach(title => {
            disabledVideos.add(title);
        });
        send_settings({removed:[...disabledVideos]})
        refresh_active_pool();
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            const suivantBtn = document.getElementById("suivant")
            const isSuivantVisible = suivantBtn && !suivantBtn.classList.contains("hidden")

            if (isSuivantVisible) {
                if (document.activeElement !== titleInput && document.activeElement !== timeInput) {
                    e.preventDefault()
                    e.stopPropagation()
                    next_round()
                }
            }
        }
    })

    document.addEventListener("click", (e) => {
        if (!e.target.closest("#video_title") && !e.target.closest("#suggestions") && !e.target.closest("#time_help_box")) {
            hide_suggestions()
        }
        const helpBox = document.getElementById("time_help_box")
        if (helpBox && !helpBox.classList.contains("hidden")) {
            if (!e.target.closest("#time_help_box") && !e.target.closest("button[onclick*='toggle_time_help']")) {
                helpBox.classList.add("hidden")
            }
        }
    })

}

if (document.readyState !== "loading") {
    init_website()
} else {
    document.addEventListener("DOMContentLoaded", init_website)
}