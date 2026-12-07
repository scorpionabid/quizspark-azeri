#!/usr/bin/env python3
"""
3-cü sinif Azərbaycan dili (trims.edu.az kurikulumuna uyğun)
100 PISA-tipli monitorinq sualının və 8 ədəd infoqrafik SVG şəklinin
Supabase Storage + PostgreSQL question_bank cədvəlinə yerləşdirilməsi.
"""

import json
import os
import subprocess
import urllib.request
import uuid

ADMIN_USER_ID = "81cebd9d-586b-4460-8615-6cb0ed9d1094"
SUBJECT = "Azərbaycan dili"
GRADE = "3-cü sinif"
PUBLIC_STORAGE_BASE = "https://supa.imtahan.store/storage/v1/object/public/question-images"
LOCAL_STORAGE_API = "http://127.0.0.1:8090/storage/v1/object/question-images"


def read_service_role_key() -> str:
    env_path = "/srv/quizspark-azeri/supabase-docker/.env"
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            if line.startswith("SERVICE_ROLE_KEY="):
                return line.strip().split("=", 1)[1].strip().strip('"').strip("'")
    raise RuntimeError("SERVICE_ROLE_KEY not found in supabase-docker/.env")


def upload_svg(filename: str, svg_content: str, service_key: str) -> str:
    url = f"{LOCAL_STORAGE_API}/{filename}"
    data = svg_content.encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Authorization": f"Bearer {service_key}",
            "apikey": service_key,
            "Content-Type": "image/svg+xml",
            "x-upsert": "true",
        },
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        if resp.status not in (200, 201):
            raise RuntimeError(f"Upload failed for {filename}: HTTP {resp.status}")
    return f"{PUBLIC_STORAGE_BASE}/{filename}"


def make_card_svg(title: str, subtitle: str, rows: list[tuple[str, str]], accent: str = "#1e40af") -> str:
    row_y = 115
    row_blocks = []
    for i, (left, right) in enumerate(rows):
        bg = "#f8fafc" if i % 2 == 0 else "#ffffff"
        row_blocks.append(
            f'<rect x="30" y="{row_y}" width="640" height="44" rx="6" fill="{bg}" stroke="#e2e8f0" stroke-width="1"/>'
            f'<text x="48" y="{row_y + 27}" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="bold" fill="#0f172a">{left}</text>'
            f'<text x="270" y="{row_y + 27}" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" fill="#334155">{right}</text>'
        )
        row_y += 52

    height = row_y + 26
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="700" height="{height}" viewBox="0 0 700 {height}">
  <rect width="700" height="{height}" rx="14" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
  <rect x="0" y="0" width="700" height="84" rx="14" fill="{accent}"/>
  <rect x="0" y="70" width="700" height="14" fill="{accent}"/>
  <text x="32" y="38" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" font-weight="bold" fill="#ffffff">{title}</text>
  <text x="32" y="64" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" fill="#e2e8f0">{subtitle}</text>
  {"".join(row_blocks)}
</svg>'''


INFOGRAPHICS = {
    "ferd": (
        "pisa_g3_ferd_kitabxana.svg",
        make_card_svg(
            "3A Sinif Kitabxanası — İstifadə Qaydaları",
            "Oxucular üçün həftəlik məlumat lövhəsi",
            [
                ("İş günləri:", "Bazar ertəsi – Cümə (08:30 – 15:30)"),
                ("Maksimum kitab:", "Eyni vaxtda 2 kitab götürmək olar"),
                ("Qaytarma müddəti:", "7 gün (gecikmədə sinif rəhbərinə bildirilir)"),
                ("Kitabın qorunması:", "Səhifələri qatlamaq və qələmlə yazmaq olmaz"),
                ("Ən fəal oxucu:", "Ayda 4+ kitab oxuyana təşəkkürnamə verilir"),
            ],
            "#1d4ed8",
        ),
    ),
    "dunya": (
        "pisa_g3_dunya_seyahet.svg",
        make_card_svg(
            "Məktəb Ekskursiya Cədvəli — Tarixi Abidələr",
            "3-cü siniflər üçün yaz səyahəti marşrutu",
            [
                ("09:00 – Çıxış:", "Məktəbin həyətindən avtobusla yola düşmə"),
                ("10:00 – Qobustan:", "Qayaüstü rəsmlər muzeyinə baxış (45 dəq)"),
                ("12:00 – Nahar:", "Açıq havada istirahət və piknik"),
                ("13:30 – Atəşgah:", "Tarixi abidə haqqında bələdçi söhbəti"),
                ("15:30 – Qayıdış:", "Məktəbə dönüş və təəssüratların yazılması"),
            ],
            "#0f766e",
        ),
    ),
    "heyvan": (
        "pisa_g3_heyvanlar_cedvel.svg",
        make_card_svg(
            "Qəribə Heyvanların Müqayisəsi",
            "Təbiət ensiklopediyasından faktlar cədvəli",
            [
                ("Delfin:", "Ağciyərlə nəfəs alır · 40 km/saat · Sürüdə yaşayır"),
                ("Pinqvin:", "Uça bilmir · Əla üzür · Antarktidada yaşayır"),
                ("Afrika fili:", "Qurunun ən iri heyvanı · Bitki yeyir · Xortumu var"),
                ("Manqust:", "Çevik və cəsurdur · Zəhərli ilanlardan qorxmur"),
                ("Mamont:", "Qədimdə yaşayıb · Qalın yunlu olub · Nəsli kəsilib"),
            ],
            "#15803d",
        ),
    ),
    "felaket": (
        "pisa_g3_felaket_tehlukesizlik.svg",
        make_card_svg(
            "Təbii Fəlakətlərdə Təhlükəsizlik Yaddaşı",
            "Fövqəladə Hallar üzrə şagird bələdçisi",
            [
                ("Meşə yanğını:", "Ocağı söndürmədən getmə · Tüstü görsən 112-yə zəng et"),
                ("Sel və daşqın:", "Dərhal hündür yerə çıx · Axar suya girmə"),
                ("Dənizdə fırtına:", "Sahildən uzaqlaş · Xəbərdarlıq bayrağına bax"),
                ("Sunami xəbəri:", "Sahil zonasını tərk et · Yüksəkliyə qalx"),
                ("Əsas qayda:", "Təşvişə düşmə · Böyüklərin göstərişinə əməl et"),
            ],
            "#b91c1c",
        ),
    ),
    "ixtira": (
        "pisa_g3_ixtiralar_xetti.svg",
        make_card_svg(
            "Böyük İxtiralar — Zaman Xətti",
            "İnsan zəkasının həyatımızı dəyişən kəşfləri",
            [
                ("Təkər (~e.ə. 3500):", "Yük daşımağı və səyahəti asanlaşdırdı"),
                ("Kağız (105-ci il):", "Biliklərin yazılması və qorunmasını sürətləndirdi"),
                ("Kompas (XI əsr):", "Dənizçilərə istiqaməti tapmaqda kömək etdi"),
                ("Çap dəzgahı (1440):", "Kitabların çoxaldılmasını mümkün etdi"),
                ("Elektrik lampası (1879):", "Gecələri işıqlandırdı, məktəb və evləri aydınlatdı"),
            ],
            "#6d28d9",
        ),
    ),
    "qehreman": (
        "pisa_g3_qehremanlar_lovhe.svg",
        make_card_svg(
            "Vətən Qəhrəmanları — Şərəf Lövhəsi",
            "3-cü sinif təqdimat müsabiqəsinin məlumatı",
            [
                ("Məqsəd:", "Tarixi və müasir qəhrəmanlarımızı tanımaq"),
                ("Mövzular:", "Qədim sərkərdələr · Milli Qəhrəmanlar · Zəfər tarixi"),
                ("Təqdimat forması:", "Qısa mətn (1 səhifə) və ya şəkil-plakat"),
                ("Son tarix:", "20 Noyabr saat 14:00-a qədər sinif rəhbərinə"),
                ("Qiymətləndirmə:", "Faktların dəqiqliyi, səlis nitq və tərtibat"),
            ],
            "#9a3412",
        ),
    ),
    "odlar": (
        "pisa_g3_qiz_qalasi.svg",
        make_card_svg(
            "Qız Qalası — Tarixi İnfoqrafika",
            "Bakı, İçərişəhər · Dünya İrsi Abidəsi",
            [
                ("Yerləşməsi:", "Bakı şəhəri, İçərişəhərin cənub-şərq hissəsi"),
                ("Hündürlüyü:", "Təxminən 29,5 metr (8 mərtəbəli bina hündürlüyündə)"),
                ("Divar qalınlığı:", "Aşağı hissədə 5 metr, yuxarıda 4 metr"),
                ("UNESCO statusu:", "2000-ci ildən Dünya Mədəni İrsi siyahısındadır"),
                ("Mərtəbələr:", "8 mərtəbədən ibarətdir, daş pilləkənlərlə birləşir"),
            ],
            "#0369a1",
        ),
    ),
    "hikmet": (
        "pisa_g3_hikmet_cedvel.svg",
        make_card_svg(
            "3B Sinfinin 'Əmək və Oxu' Həftəlik Planı",
            "Hikmət xəzinəsi bölməsi üzrə praktik tapşırıq",
            [
                ("Bazar ertəsi:", "Sinif güllərinə qulluq · 15 dəq ucadan oxu"),
                ("Çərşənbə axşamı:", "Atalar sözləri dəftərinə 3 yeni nümunə yazmaq"),
                ("Çərşənbə:", "Kitab rəfini səliqəyə salmaq · Nağıl müzakirəsi"),
                ("Cümə axşamı:", "Qrup işi: 'Birlikdə güc var' divar qəzeti"),
                ("Cümə:", "Həftənin yekunu və oxunan əsərlərin təqdimatı"),
            ],
            "#4338ca",
        ),
    ),
}


def q(
    topic: str,
    standard: str,
    level: str,
    qtype: str,
    text: str,
    options: list[str] | None,
    answer: str,
    explanation: str,
    bloom: str = "anlama",
    image_key: str | None = None,
    tags: list[str] | None = None,
) -> dict:
    diff_map = {"I": "asan", "II": "orta", "III": "orta", "IV": "çətin"}
    weight_map = {"I": 5, "II": 10, "III": 15, "IV": 20}
    return {
        "topic": topic,
        "curriculum_standard": standard,
        "difficulty_level": level,
        "difficulty": diff_map[level],
        "weight": weight_map[level],
        "question_type": qtype,
        "question_text": text,
        "options": options,
        "correct_answer": answer,
        "explanation": explanation,
        "bloom_level": bloom,
        "image_key": image_key,
        "tags": tags or ["PISA", "monitorinq", "3-cü sinif", "trims.edu.az"],
    }


def build_100_questions() -> list[dict]:
    items: list[dict] = []

    # ── BÖLMƏ 1: FƏRD VƏ TOPLUM (13 sual) ────────────────────────────────────
    t1 = "1. Fərd və toplum"
    p_durustluk = (
        "Mətn:\n"
        "Araz tənəffüsdə sinif yoldaşı Əlinin masasının üstündəki rəngli qələmi təsadüfən yerə saldı və ucu sındı. "
        "Sinifdə heç kim bunu görməmişdi. Araz əvvəlcə qorxdu, amma sonra Əlinin yanına gedib səhvini etiraf etdi və öz qələmini ona verdi. "
        "Əli əsəbiləşmədi, əksinə, Arazın doğru danışmasına sevindi."
    )
    items.extend([
        q(t1, "3-1.1.1", "I", "multiple_choice",
          f"{p_durustluk}\n\nHadisə harada və nə vaxt baş verib?",
          ["Dərsdən sonra məktəb həyətində", "Tənəffüsdə sinif otağında", "Kitabxanada axşamüstü", "İdman zalında yarış vaxtı"],
          "Tənəffüsdə sinif otağında",
          "Mətndə hadisənin tənəffüsdə, sinifdə masanın yanında baş verdiyi açıq göstərilib.", "bilmə"),
        q(t1, "3-2.2.1", "II", "multiple_choice",
          f"{p_durustluk}\n\nAraz niyə əvvəlcə qorxdu, amma sonra həqiqəti söylədi?",
          ["Müəllim onu cəzalandıracaqdı", "Əli ilə dostluğunu və dürüstlüyü qorumaq istədi", "Yeni qələm almağa pulu yox idi", "Yoldaşları ona güldü"],
          "Əli ilə dostluğunu və dürüstlüyü qorumaq istədi",
          "Mətnin əsas ideyası səhvi gizlətməmək və dürüst davranmaqdır.", "anlama"),
        q(t1, "3-2.2.3", "III", "multiple_choice",
          f"{p_durustluk}\n\nƏgər Araz qələmi gizlətsəydi, mətnin sonu necə dəyişərdi?",
          ["Əli bunu eşidib çox sevinərdi", "Dostlar arasında inam azalardı", "Qələm öz-özünə bərpa olunardı", "Sinifdə heç bir dəyişiklik olmazdı"],
          "Dostlar arasında inam azalardı",
          "Səhvi gizlətmək dostluqda etibarı zədələyir.", "təhlil"),
        q(t1, "3-4.1.2", "II", "multiple_choice",
          f"{p_durustluk}\n\nMətndəki 'etiraf etdi' ifadəsini hansı sözlə əvəz etmək olar?",
          ["Gizlətdi", "Boynuna aldı", "Unutdu", "Təkrar etdi"],
          "Boynuna aldı",
          "'Etiraf etmək' səhvini və ya həqiqəti açıq şəkildə boynuna almaq deməkdir.", "tətbiq"),
        q(t1, "3-2.1.1", "I", "multiple_choice",
          "Şəkilə (3A Sinif Kitabxanası lövhəsi) baxın. Şagird eyni vaxtda ən çox neçə kitab götürə bilər?",
          ["1 kitab", "2 kitab", "4 kitab", "Limitsiz"],
          "2 kitab",
          "Elan lövhəsində 'Maksimum kitab: Eyni vaxtda 2 kitab götürmək olar' yazılıb.", "bilmə", "ferd"),
        q(t1, "3-2.2.2", "III", "multiple_choice",
          "Şəkilə (3A Sinif Kitabxanası lövhəsi) əsasən hansı şagird qaydanı POZUB?",
          ["Çərşənbə günü saat 11:00-da 1 kitab götürən Lalə", "Kitabı 6 günə oxuyub qaytaran Murad", "Kitabın maraqlı yerinin altından qələmlə xətt çəkən Kənan", "Ayda 5 kitab oxuyub təşəkkürnamə alan Aysel"],
          "Kitabın maraqlı yerinin altından qələmlə xətt çəkən Kənan",
          "Lövhədə 'Səhifələri qatlamaq və qələmlə yazmaq olmaz' qaydası qeyd edilib.", "təhlil", "ferd"),
        q(t1, "3-2.2.4", "IV", "multiple_choice",
          "Şəkilə (3A Sinif Kitabxanası lövhəsi) görə, kitabxana şənbə günü saat 10:00-da açıqdırmı?",
          ["Bəli, bütün həftə boyu işləyir", "Xeyr, yalnız iş günləri açıqdır", "Bəli, yalnız müəllimlər üçün açıqdır", "Xeyr, saat 10:00-da bağlanır"],
          "Xeyr, yalnız iş günləri açıqdır",
          "Elanın ilk sətrində iş günlərinin Bazar ertəsi – Cümə arası olduğu göstərilir.", "qiymətləndirmə", "ferd"),
        q(t1, "3-4.1.1", "I", "short_answer",
          "Şəkilə (3A Sinif Kitabxanası lövhəsi) əsasən, götürülən kitabı neçə gün ərzində qaytarmaq lazımdır? (Rəqəmlə yazın)",
          None, "7",
          "Qaytarma müddəti 7 gündür.", "bilmə", "ferd"),
        q(t1, "3-2.2.1", "II", "multiple_choice",
          "Mətn:\n'Yağışlı gündə Nərmin küçədə islanmış kiçik bir pişik balası gördü. O, çətirini pişiyin üstünə tutub onu quru yerə apardı və qonşuları ilə birlikdə ona yemək verdi.'\nBu hərəkət Nərminin hansı keyfiyyətini göstərir?",
          ["Nikbinlik", "Mərhəmət", "Tələskənlik", "Qorxaqlıq"],
          "Mərhəmət",
          "Köməksiz canlıya qayğı göstərmək mərhəmət nümunəsidir.", "anlama"),
        q(t1, "3-2.2.3", "III", "multiple_choice",
          "Mətn:\n'Elşən komanda layihəsində öz hissəsini vaxtında hazırlamadı. Nəticədə bütün qrup təqdimatda çətinlik çəkdi.'\nBu vəziyyətdə məsuliyyət nəyi tələb edirdi?",
          ["İşi başqasının üstünə atmağı", "Öz öhdəliyini vaxtında yerinə yetirməyi", "Layihədən çıxmağı", "Heç kimə deməməyi"],
          "Öz öhdəliyini vaxtında yerinə yetirməyi",
          "Məsuliyyət verilən sözə və komanda işinə vaxtında əməl etməkdir.", "təhlil"),
        q(t1, "3-4.1.3", "II", "true_false",
          "'Nikbin insan çətinliklərlə üzləşəndə də ümidini itirmir və çıxış yolu axtarır.' Bu fikir doğrudurmu?",
          ["Doğru", "Yanlış"],
          "Doğru",
          "Nikbinlik həyata ümidlə və müsbət baxmaqdır.", "anlama"),
        q(t1, "3-4.2.1", "III", "multiple_choice",
          "Hansı cümlədə 'açıq' sözü məcazi mənada işlənib?",
          ["Pəncərə açıq olduğu üçün otaq sərin idi.", "Mağaza səhər saat 9-da açıq olur.", "Səmimi və açıq ürəkli dost hamıya lazımdır.", "Qutunun qapağı açıq qalmışdı."],
          "Səmimi və açıq ürəkli dost hamıya lazımdır.",
          "'Açıq ürəkli' birləşməsində 'açıq' sözü səmimi, xeyirxah mənasında məcazi işlənib.", "təhlil"),
        q(t1, "3-2.2.4", "IV", "multiple_choice",
          "Dostluq haqqında hansı atalar sözü 'çətin gündə yanında olmayan dost əsl dost deyil' fikrini ən yaxşı ifadə edir?",
          ["Dost dar gündə tanınar.", "Ağac meyvəsi ilə tanınar.", "İş insanın cövhəridir.", "Söz gümüşdürsə, sükut qızıldır."],
          "Dost dar gündə tanınar.",
          "Atalar sözü çətin (dar) gündə sadiq qalan dostun əsl dost olduğunu bildirir.", "qiymətləndirmə"),
    ])

    # ── BÖLMƏ 2: DÜNYAMIZI TANIYAQ (13 sual) ──────────────────────────────────
    t2 = "2. Dünyamızı tanıyaq"
    p_novruz = (
        "Mətn:\n"
        "Novruz bayramı baharın gəlişini müjdələyir. İnsanlar bayramdan əvvəl evlərini təmizləyir, səməni cücərdir və şəkərbura, paxlava bişirirlər. "
        "Küsülülər barışır, qonşular bir-birinə bayram payı göndərir. Tonqal üstündən atlanarkən insanlar bütün ağırlıqların geridə qalmasını arzulayırlar."
    )
    items.extend([
        q(t2, "3-1.1.1", "I", "multiple_choice",
          f"{p_novruz}\n\nMətnə görə Novruzdan əvvəl insanlar nə edirlər?",
          ["Məktəbləri bağlayırlar", "Evlərini təmizləyir və səməni cücərdirlər", "Yalnız dənizə gedirlər", "Ağacları kəsirlər"],
          "Evlərini təmizləyir və səməni cücərdirlər",
          "Mətndə evlərin təmizləndiyi, səməni cücərdildiyi və şirniyyat bişirildiyi yazılıb.", "bilmə"),
        q(t2, "3-2.2.2", "II", "multiple_choice",
          f"{p_novruz}\n\n'Küsülülərin barışması və bayram payı göndərilməsi' adəti nəyi göstərir?",
          ["Novruzun birlik, sevgi və mehribanlıq bayramı olduğunu", "İnsanların yalnız yemək bişirdiyini", "Bayramın qışda keçirildiyini", "Yalnız uşaqların iştirak etdiyini"],
          "Novruzun birlik, sevgi və mehribanlıq bayramı olduğunu",
          "Barışmaq və pay göndərmək insanlar arasında mehribanlığı gücləndirir.", "anlama"),
        q(t2, "3-2.1.1", "I", "multiple_choice",
          "Şəkilə (Məktəb Ekskursiya Cədvəli) baxın. Şagirdlər Qobustan muzeyinə saat neçədə çatırlar?",
          ["09:00-da", "10:00-da", "12:00-da", "13:30-da"],
          "10:00-da",
          "Cədvəldə Qobustan qayaüstü rəsmlər muzeyinə baxış saat 10:00 göstərilib.", "bilmə", "dunya"),
        q(t2, "3-2.2.2", "II", "multiple_choice",
          "Şəkilə (Məktəb Ekskursiya Cədvəli) görə, nahardan dərhal sonra hansı məkana gediləcək?",
          ["Məktəb həyətinə", "Qobustan muzeyinə", "Atəşgah abidəsinə", "Kitabxanaya"],
          "Atəşgah abidəsinə",
          "12:00-da nahar, 13:30-da isə Atəşgaha səfər nəzərdə tutulub.", "anlama", "dunya"),
        q(t2, "3-2.2.3", "III", "short_answer",
          "Şəkilə (Məktəb Ekskursiya Cədvəli) əsasən, bütün ekskursiya saat 09:00-dan 15:30-a qədər cəmi neçə saat yarım davam edir? (Məs: 6.5)",
          None, "6.5",
          "09:00-dan 15:30-a qədər 6 saat 30 dəqiqə (6.5 saat) vaxt keçir.", "tətbiq", "dunya"),
        q(t2, "3-2.2.4", "IV", "multiple_choice",
          "Şəkilə (Məktəb Ekskursiya Cədvəli) görə, niyə proqramın sonunda 'təəssüratların yazılması' qeyd edilib?",
          ["Gördüklərini yadda saxlamaq üçün", "Avtobusun vaxtını gözləmək üçün", "Açıq havada nahar etmək üçün", "Yalnız növbəti dərsə keçmək üçün"],
          "Gördüklərini yadda saxlamaq üçün",
          "Səyahət sonrası təəssürat yazmaq müşahidə və yazılı nitq bacarığını inkişaf etdirir.", "qiymətləndirmə", "dunya"),
        q(t2, "3-2.2.1", "II", "multiple_choice",
          "Mətn:\n'Dünyanın müxtəlif ölkələrində insanların geyimləri, dilləri və yeməkləri fərqli olsa da, hamı sülh və dostluq içində yaşamaq istəyir.'\nBu cümlədən hansı nəticə çıxır?",
          ["Fərqli mədəniyyətlərə hörmət etmək vacibdir", "Bütün xalqlar eyni dildə danışır", "Səyahət etmək təhlükəlidir", "Yalnız bir ölkə gözəldir"],
          "Fərqli mədəniyyətlərə hörmət etmək vacibdir",
          "Müxtəlifliklərə baxmayaraq ortaq dəyərlər insanları birləşdirir.", "anlama"),
        q(t2, "3-4.1.1", "I", "multiple_choice",
          "Hansı sıradakı bütün sözlər düzgün yazılıb?",
          ["Azərbaycan, bayrağ, vətən", "Azərbaycan, bayraq, vətən", "Azəbaycan, bayraq, vətən", "Azərbaycan, bayraq, vətəm"],
          "Azərbaycan, bayraq, vətən",
          "Doğru yazılış: Azərbaycan, bayraq, vətən.", "bilmə"),
        q(t2, "3-4.1.2", "II", "multiple_choice",
          "'Tarixi abidələri qorumaq hər bir vətəndaşın borcudur' cümləsində 'qorumaq' sözünün antonimi hansıdır?",
          ["Mühafizə etmək", "Dağıtmaq", "Bəzəmək", "İzləmək"],
          "Dağıtmaq",
          "Qorumaq sözünün əks mənası dağıtmaq, məhv etməkdir.", "tətbiq"),
        q(t2, "3-2.2.3", "III", "multiple_choice",
          "Mətn:\n'Turistlər İçərişəhəri gəzərkən köhnə qala divarlarına adlarını yazmaq istədilər. Bələdçi onlara bunun abidəyə zərər verdiyini başa saldı.'\nBələdçinin bu hərəkəti nəyi qorumağa yönəlib?",
          ["Tarixi irsin qorunmasını", "Turistlərin boş vaxtını", "Şəhərin hava şəraitini", "Mağazaların gündəlik satışını"],
          "Tarixi irsin qorunmasını",
          "Tarixi abidələrə yazı yazmaq onları korlayır; bələdçi mədəni irsi qoruyur.", "təhlil"),
        q(t2, "3-4.2.2", "II", "true_false",
          "'Xalqlar' sözündə '-lar' cəm şəkilçisidir. Doğrudurmu?",
          ["Doğru", "Yanlış"],
          "Doğru",
          "Xalq (tək) + -lar (cəm şəkilçisi) = xalqlar.", "bilmə"),
        q(t2, "3-4.2.1", "III", "short_answer",
          "'Qədim abidə' birləşməsində 'qədim' sözü hansı nitq hissəsidir? (Bir sözlə yazın)",
          None, "Sifət",
          "'Qədim' əşyanın əlamətini bildirir (necə? nə cür?), ona görə sifətdir.", "tətbiq"),
        q(t2, "3-2.2.4", "IV", "multiple_choice",
          "Azərbaycanı xarici qonağa qısa təqdim etmək üçün hansı cümlə daha məlumatverici və dolğundur?",
          ["Azərbaycan olduqca gözəl bir yerdir.", "Azərbaycan qədim abidələri və mədəniyyəti ilə tanınır.", "Burada çoxlu hündür binalar var.", "Bakı Xəzər dənizinin sahilindədir."],
          "Azərbaycan qədim abidələri və mədəniyyəti ilə tanınır.",
          "PISA üslubunda təqdimatda faktlar və ümumiləşdirici məlumat birləşdirilir.", "qiymətləndirmə"),
    ])

    # ── BÖLMƏ 3: QƏRİBƏ HEYVANLAR (13 sual) ───────────────────────────────────
    t3 = "3. Qəribə heyvanlar"
    p_delfin = (
        "Mətn:\n"
        "Çoxları delfini balıq hesab edir, lakin delfin məməli heyvandır. O, balıqlar kimi qəlsəmə ilə deyil, ağciyərlə nəfəs alır. "
        "Buna görə də tez-tez suyun üzünə çıxıb hava udur. Delfinlər bir-biri ilə xüsusi fit səsləri vasitəsilə əlaqə saxlayır və çətin vəziyyətdə olan sürü üzvlərinə kömək edirlər."
    )
    items.extend([
        q(t3, "3-1.1.1", "I", "multiple_choice",
          f"{p_delfin}\n\nDelfin niyə tez-tez suyun üzünə çıxır?",
          ["Günəşlənmək üçün", "Ağciyərlə nəfəs aldığına görə hava udmaq üçün", "Yalnız oynamaq üçün", "Balıqlardan qaçmaq üçün"],
          "Ağciyərlə nəfəs aldığına görə hava udmaq üçün",
          "Mətndə delfinin ağciyərlə nəfəs aldığı və buna görə hava udmağa çıxdığı yazılıb.", "bilmə"),
        q(t3, "3-2.2.2", "II", "multiple_choice",
          f"{p_delfin}\n\nDelfinlərin bir-biri ilə ünsiyyət qurma üsulu hansıdır?",
          ["Rənglərini dəyişməklə", "Xüsusi fit səsləri ilə", "Quyruğunu yerə vurmaqla", "Heç bir əlaqə saxlamırlar"],
          "Xüsusi fit səsləri ilə",
          "Mətndə xüsusi fit səsləri vasitəsilə əlaqə saxladıqları göstərilib.", "anlama"),
        q(t3, "3-2.2.3", "III", "multiple_choice",
          f"{p_delfin}\n\nMətnə əsasən, 'delfinlər balıqdır' fikri niyə YANLIŞDIR?",
          ["Çünki delfin suda üzmür", "Çünki o, ağciyərlə nəfəs alır", "Çünki delfin havada uça bilir", "Çünki delfin yalnız bitki yeyir"],
          "Çünki o, ağciyərlə nəfəs alır",
          "Balıqlar qəlsəmə ilə, məməli olan delfin isə ağciyərlə nəfəs alır.", "təhlil"),
        q(t3, "3-2.1.1", "I", "multiple_choice",
          "Şəkilə (Qəribə Heyvanların Müqayisəsi cədvəli) baxın. Qurunun ən iri heyvanı hansıdır?",
          ["Delfin", "Pinqvin", "Afrika fili", "Manqust"],
          "Afrika fili",
          "Cədvəldə Afrika fili haqqında 'Qurunun ən iri heyvanı' yazılıb.", "bilmə", "heyvan"),
        q(t3, "3-2.2.2", "II", "multiple_choice",
          "Şəkilə (Qəribə Heyvanların Müqayisəsi cədvəli) görə, hansı heyvanın nəsli artıq kəsilib?",
          ["Manqustun", "Mamontun", "Pinqvinin", "Delfinin"],
          "Mamontun",
          "Cədvəlin son sətrində mamontun qədimdə yaşadığı və nəslinin kəsildiyi qeyd olunub.", "anlama", "heyvan"),
        q(t3, "3-2.2.3", "III", "multiple_choice",
          "Şəkilə (Qəribə Heyvanların Müqayisəsi cədvəli) əsasən, pinqvin və delfinin ORTAQ cəhəti hansıdır?",
          ["Hər ikisi Antarktidada yaşayır", "Hər ikisi suda yaxşı üzür", "Hər ikisi uça bilir", "Hər ikisinin xortumu var"],
          "Hər ikisi suda yaxşı üzür",
          "Cədvəldə pinqvinin əla üzdüyü, delfinin isə suda 40 km/saat sürətlə üzdüyü görünür.", "təhlil", "heyvan"),
        q(t3, "3-2.2.4", "IV", "multiple_choice",
          "Şəkilə (Qəribə Heyvanların Müqayisəsi cədvəli) əsasən, hansı iki heyvanın eyni dövrdə qarşılaşma ehtimalı YOXDUR?",
          ["Mamont və Afrika fili", "Delfin və dəniz canlıları", "Manqust və zəhərli ilanlar", "Afrika fili və meşə quşları"],
          "Mamont və Afrika fili",
          "Mamontun nəsli kəsildiyi üçün müasir Afrika fili ilə qarşılaşa bilməz.", "qiymətləndirmə", "heyvan"),
        q(t3, "3-2.2.1", "II", "multiple_choice",
          "Mətn:\n'Nadir meşə heyvanlarını qorumaq üçün qoruqlar yaradılır. Qoruqlarda ov etmək və ağacları kəsmək qəti qadağandır.'\nQoruqların yaradılmasında əsas məqsəd nədir?",
          ["Heyvanları satmaq", "Nadir heyvanların nəslini qorumaq və artırmaq", "Yalnız turist bileti satmaq", "Meşəni təmizləmək"],
          "Nadir heyvanların nəslini qorumaq və artırmaq",
          "Qoruqlar təbiəti və nəsli kəsilməkdə olan növləri mühafizə edir.", "anlama"),
        q(t3, "3-4.1.2", "II", "short_answer",
          "'Cəsur manqust' birləşməsində 'cəsur' sözünün yaxınmənalı (sinonim) qarşılığını yazın (məs: igid / qorxmaz).",
          None, "qorxmaz",
          "Cəsur — qorxmaz, igid, ürəkli mənasını verir.", "tətbiq"),
        q(t3, "3-4.1.1", "I", "true_false",
          "'Antarktida' Yer kürəsinin ən soyuq qitələrindən biridir və pinqvinlər orada yaşayır. Doğrudurmu?",
          ["Doğru", "Yanlış"],
          "Doğru",
          "Pinqvinlər Antarktidanın soyuq iqliminə uyğunlaşmış canlılardır.", "bilmə"),
        q(t3, "3-4.2.1", "II", "multiple_choice",
          "'İri fil yavaş-yavaş yeriyirdi' cümləsində neçə ədəd isim var?",
          ["1 (fil)", "2 (iri, fil)", "3 (iri, fil, yeriyirdi)", "0"],
          "1 (fil)",
          "'Fil' isimdir (nə?), 'iri' sifət, 'yavaş-yavaş' zərf, 'yeriyirdi' isə feldir.", "tətbiq"),
        q(t3, "3-2.2.3", "III", "multiple_choice",
          "Mətn:\n'Mamontların bədəni qalın tüklə örtülü idi. Buzlaq dövründən sonra iqlim istiləşdi və onların qida mənbələri azaldı.'\nMətnə görə, mamontların yox olmasının səbəblərindən biri nə idi?",
          ["İqlimin dəyişməsi və qida azalması", "Suda yaşamağa başlaması", "Çox sürətli qaçması", "Dənizə köçməsi"],
          "İqlimin dəyişməsi və qida azalması",
          "İqlim istiləşməsi və qida çatışmazlığı məhv olmaya təsir göstərib.", "təhlil"),
        q(t3, "3-2.2.4", "IV", "multiple_choice",
          "Nadir heyvanlar haqqında məlumat lövhəsi hazırlayarkən hansı məlumatı daxil etmək DAHA vacibdir?",
          ["Heyvanın sevdiyi rəngləri", "Yaşadığı yeri və qorunma səbəbini", "Yalnız şəklinin ölçüsünü", "Heç bir məlumat yazmamağı"],
          "Yaşadığı yeri və qorunma səbəbini",
          "Elmi-maarifləndirici mətnlərdə yaşayış yeri, qidalanma və mühafizə səbəbi əsasdır.", "qiymətləndirmə"),
    ])

    # ── BÖLMƏ 4: TƏBİİ FƏLAKƏTLƏR (13 sual) ──────────────────────────────────
    t4 = "4. Təbii fəlakətlər"
    p_mese = (
        "Mətn:\n"
        "Meşə yanğınlarının çoxu insanların diqqətsizliyi ucbatından baş verir. Piknikdən sonra tam söndürülməmiş köz, "
        "küləyin təsiri ilə quru otları alışdırır və böyük yanğına çevrilir. Bir ağacın böyüməsi üçün onlarla il lazımdır, amma yanğın onu bir neçə dəqiqədə məhv edir."
    )
    items.extend([
        q(t4, "3-1.1.1", "I", "multiple_choice",
          f"{p_mese}\n\nMətnə görə, meşə yanğınlarının əsas səbəbi nədir?",
          ["Yağışların çox yağması", "İnsanların diqqətsizliyi və söndürülməmiş ocaq", "Quşların yuvaları", "Ağacların hündürlüyü"],
          "İnsanların diqqətsizliyi və söndürülməmiş ocaq",
          "Mətndə tam söndürülməmiş közün küləklə yanğına səbəb olduğu bildirilir.", "bilmə"),
        q(t4, "3-2.2.2", "II", "multiple_choice",
          f"{p_mese}\n\nMüəllif 'Bir ağacın böyüməsi üçün onlarla il lazımdır, amma yanğın onu bir neçə dəqiqədə məhv edir' cümləsi ilə nə demək istəyir?",
          ["Ağaclar meşədə çox tez böyüyür", "Təbiəti bərpa etmək çox çətindir", "Yanğın meşəyə fayda gətirir", "İnsanlar meşəyə getməməlidir"],
          "Təbiəti bərpa etmək çox çətindir",
          "Onlarla illə bir neçə dəqiqənin müqayisəsi təbiəti qorumağın nə qədər vacib olduğunu vurğulayır.", "anlama"),
        q(t4, "3-2.1.1", "I", "multiple_choice",
          "Şəkilə (Təbii Fəlakətlərdə Təhlükəsizlik Yaddaşı) baxın. Meşədə tüstü gördükdə hansı nömrəyə zəng etmək lazımdır?",
          ["102", "112", "104", "109"],
          "112",
          "Yaddaş vərəqində 'Tüstü görsən 112-yə zəng et' yazılıb.", "bilmə", "felaket"),
        q(t4, "3-2.2.2", "II", "multiple_choice",
          "Şəkilə (Təbii Fəlakətlərdə Təhlükəsizlik Yaddaşı) görə, sel və daşqın zamanı ilk nə etməliyik?",
          ["Axar suyun içinə girməliyik", "Dərhal hündür yerə çıxmalıyıq", "Zirzəmiyə enməliyik", "Sahilə yaxınlaşmalıyıq"],
          "Dərhal hündür yerə çıxmalıyıq",
          "Sxemdə sel və daşqın zamanı hündür yerə çıxmaq və axar suya girməmək tövsiyə olunur.", "anlama", "felaket"),
        q(t4, "3-2.2.3", "III", "multiple_choice",
          "Şəkilə (Təbii Fəlakətlərdə Təhlükəsizlik Yaddaşı) əsasən, dənizdə fırtına və sunami təhlükəsinin ORTAQ qaydası nədir?",
          ["Suya baş vurmaq", "Sahildən uzaqlaşmaq", "Ocaq qalamaq", "Qayıqla dənizə çıxmaq"],
          "Sahildən uzaqlaşmaq",
          "Hər iki halda sahil zonasından uzaqlaşmaq və təhlükəsiz yüksəkliyə çəkilmək tələb olunur.", "təhlil", "felaket"),
        q(t4, "3-2.2.4", "IV", "multiple_choice",
          "Şəkilə (Təbii Fəlakətlərdə Təhlükəsizlik Yaddaşı) görə, niyə 'Əsas qayda: Təşvişə düşmə' yazılıb?",
          ["Təşviş düzgün qərar verməyə mane olur", "Təhlükə zamanı gülmək lazımdır", "Fəlakət zamanı qorxu hiss olunmur", "Yalnız böyüklər sakit qala bilir"],
          "Təşviş düzgün qərar verməyə mane olur",
          "Sakit qalmaq böyüklərin göstərişinə düzgün əməl etməyə imkan verir.", "qiymətləndirmə", "felaket"),
        q(t4, "3-2.2.1", "II", "multiple_choice",
          "Mətn:\n'Okeanın dibində baş verən güclü zəlzələ nəhəng dalğalar yaradır. Bu nəhəng dalğalar sahilə doğru hərəkət edəndə sunami adlanır.'\nSunami necə yaranır?",
          ["Yağış yağanda", "Okeanın dibində baş verən zəlzələ nəticəsində", "Qar əriyəndə", "Gecə düşəndə"],
          "Okeanın dibində baş verən zəlzələ nəticəsində",
          "Mətndə okean dibindəki zəlzələnin nəhəng dalğalar yaratdığı qeyd olunur.", "anlama"),
        q(t4, "3-4.1.2", "II", "short_answer",
          "'Fəlakət' sözünün əks mənalı (və ya müsbət hadisə bildirən) qarşılığı deyil, yaxın mənalı sözünü yazın (məs: bəla / qəza / müsibət).",
          None, "bəla",
          "Fəlakət sözünə yaxın mənalı sözlər: bəla, müsibət, böyük zərər.", "tətbiq"),
        q(t4, "3-4.1.1", "I", "true_false",
          "'Sel və daşqın zamanı axar suyun dərinliyi az görünsə belə, ona girmək təhlükəlidir.' Doğrudurmu?",
          ["Doğru", "Yanlış"],
          "Doğru",
          "Güclü axın insanı yıxa və apara bilər, ona görə axar suya girmək olmaz.", "bilmə"),
        q(t4, "3-4.2.1", "II", "multiple_choice",
          "'Güclü külək ağacları əydi' cümləsində 'əydi' sözü hansı suala cavab verir?",
          ["Kim?", "Necə?", "Nə etdi?", "Harada?"],
          "Nə etdi?",
          "'Əydi' hərəkət bildirən feldir və 'nə etdi?' sualına cavab verir.", "tətbiq"),
        q(t4, "3-2.2.3", "III", "multiple_choice",
          "Dağlıq kənddə yaşayan ailə yazda qarların sürətlə əridiyini və çayın suyunun kəskin artdığını görür. Onlar hansı təbii hadisəyə qarşı ehtiyatlı olmalıdırlar?",
          ["Quraqlığa", "Daşqın və selə", "Meşə yanğınına", "Sunamiyə"],
          "Daşqın və selə",
          "Qarların sürətlə əriməsi və çayın daşması sel və daşqın təhlükəsi yaradır.", "təhlil"),
        q(t4, "3-4.2.2", "III", "multiple_choice",
          "Hansı cümlə məqsəd və intonasiyasına görə NİDA cümləsidir?",
          ["Sel suları kəndə çatdı.", "Təhlükəsiz yerə çıxın!", "Dənizdə fırtına nə vaxt başlayacaq?", "Yağış sakit yağırdı."],
          "Təhlükəsiz yerə çıxın!",
          "Yüksək hiss-həyəcan və çağırışla deyilən cümlə nida cümləsidir.", "tətbiq"),
        q(t4, "3-2.2.4", "IV", "multiple_choice",
          "Məktəbdə 'Təbiəti yanğından qoruyaq!' mövzusunda plakat çəkirsiniz. Hansı şüar daha təsirli olar?",
          ["Meşədə ağaclar həmişə yaşıl olur.", "Bir qığılcım meşəni məhv edər — ocağı söndür!", "Piknikdə dadlı yeməklər yeyin.", "Keçən həftə meşəyə gəzintiyə getdik."],
          "Bir qığılcım meşəni məhv edər — ocağı söndür!",
          "Plakat şüarı qısa, təsirli və konkret çağırış daşımalıdır.", "qiymətləndirmə"),
    ])

    # ── BÖLMƏ 5: İXTİRALAR (12 sual) ─────────────────────────────────────────
    t5 = "5. İxtiralar"
    p_ixtira = (
        "Mətn:\n"
        "Qədim zamanlarda insanlar böyük rəqəmləri yadda saxlamaq üçün ağac çubuqlara çərtiklər atır və ya iplərə düyünlər vururdular. "
        "Sonralar yazılı rəqəmlər ixtira edildi. Bu ixtira ticarəti, tikintini və elmin inkişafını çox asanlaşdırdı."
    )
    items.extend([
        q(t5, "3-1.1.1", "I", "multiple_choice",
          f"{p_ixtira}\n\nYazılı rəqəmlər yaranmazdan əvvəl insanlar saymaq üçün nə edirdilər?",
          ["Kompüterdən istifadə edirdilər", "Çubuqlara çərtik atır və iplərə düyün vururdular", "Telefonla zəng edirdilər", "Heç nə saymırdılar"],
          "Çubuqlara çərtik atır və iplərə düyün vururdular",
          "Mətndə çubuq və düyün üsulu açıq yazılıb.", "bilmə"),
        q(t5, "3-2.2.2", "II", "multiple_choice",
          f"{p_ixtira}\n\nRəqəmlərin ixtirası hansı sahələrə kömək etdi?",
          ["Yalnız oyunlara", "Ticarətə, tikintiyə və elmə", "Yalnız yemək bişirməyə", "Heç bir sahəyə"],
          "Ticarətə, tikintiyə və elmə",
          "Mətnin son cümləsində bu üç sahə göstərilib.", "anlama"),
        q(t5, "3-2.1.1", "I", "multiple_choice",
          "Şəkilə (Böyük İxtiralar — Zaman Xətti) baxın. Çap dəzgahı neçənci ildə ixtira edilib?",
          ["105-ci il", "1440-cı il", "1879-cu il", "E.ə. 3500"],
          "1440-cı il",
          "Zaman xəttində 'Çap dəzgahı (1440)' qeyd olunub.", "bilmə", "ixtira"),
        q(t5, "3-2.2.2", "II", "multiple_choice",
          "Şəkilə (Böyük İxtiralar — Zaman Xətti) görə, dənizçilərə istiqaməti tapmaqda hansı ixtira kömək etdi?",
          ["Təkər", "Kağız", "Kompas", "Elektrik lampası"],
          "Kompas",
          "Zaman xəttində kompasın dənizçilərə istiqamət tapmaqda kömək etdiyi yazılıb.", "anlama", "ixtira"),
        q(t5, "3-2.2.3", "III", "multiple_choice",
          "Şəkilə (Böyük İxtiralar — Zaman Xətti) əsasən, niyə kağızın ixtirası (105-ci il) çap dəzgahından (1440) əvvəl baş verməli idi?",
          ["Çünki çap üçün əvvəlcə kağız lazım idi", "Çünki kağız elektrikdən hazırlanırdı", "Çünki kompas kağızdan ağır idi", "Çünki təsadüfən belə alınmışdı"],
          "Çünki çap üçün əvvəlcə kağız lazım idi",
          "Kitabların çoxaldılması üçün əvvəlcə yazı materialı olan kağız mövcud olmalı idi.", "təhlil", "ixtira"),
        q(t5, "3-2.2.4", "IV", "multiple_choice",
          "Şəkilə (Böyük İxtiralar — Zaman Xətti) görə, bu ixtiralardan hansı olmasaydı, gecələr oxumaq və dərs hazırlamaq ən çətin olardı?",
          ["Təkər", "Elektrik lampası", "Kompas", "Heç biri"],
          "Elektrik lampası",
          "Elektrik lampası gecələri evləri və məktəbləri işıqlandırdı.", "qiymətləndirmə", "ixtira"),
        q(t5, "3-2.2.1", "II", "multiple_choice",
          "Mətn:\n'9 yaşlı Səlim yağışda ayaqqabısının islanmaması üçün köhnə plastik paketlərdən ayaqqabı örtüyü düzəltdi. Müəllimi onun bu ideyasını çox bəyəndi.'\nBu kiçik hekayə nəyi sübut edir?",
          ["İxtira üçün müşahidə və zəka kifayətdir", "Yalnız böyük fabrikdə ixtira edilir", "Plastik paketlər tamamilə yararsızdır", "Uşaqlar heç vaxt ixtira edə bilməz"],
          "İxtira üçün müşahidə və zəka kifayətdir",
          "Gündəlik problemlərə yaradıcı həll tapmaq ixtiraçılıqdır.", "anlama"),
        q(t5, "3-4.1.2", "II", "short_answer",
          "'İxtiraçı uşaqlar' ifadəsində 'ixtira' sözünün kökündən yaranan yeni sözü (səslənən kimi) yazın: bu mətndə hansı söz ixtira edən şəxsi bildirir?",
          None, "İxtiraçı",
          "'-çı' şəkilçisi ilə peşə/fəaliyyət sahibi bildirən 'ixtiraçı' sözü yaranıb.", "tətbiq"),
        q(t5, "3-4.1.1", "I", "true_false",
          "'Özün düzəlt' tapşırıqları şagirdlərdə əl bacarığını və yaradıcı düşüncəni inkişaf etdirir. Doğrudurmu?",
          ["Doğru", "Yanlış"],
          "Doğru",
          "Praktik düzəltmə işləri yaradıcılığı və düşünməni gücləndirir.", "bilmə"),
        q(t5, "3-4.2.1", "II", "multiple_choice",
          "'İlk təkər ağacdan düzəldilmişdi' cümləsində 'ilk' sözü məna baxımından nə bildirir?",
          ["Axırıncı", "Birinci, başlanğıc", "Qırıq", "Böyük"],
          "Birinci, başlanğıc",
          "'İlk' birinci, ən əvvəlki mənasını verir.", "bilmə"),
        q(t5, "3-2.2.3", "III", "multiple_choice",
          "Bir şagird kağızdan və boş qutudan qələm qabı düzəldir. O, ətraf mühitə də hansı faydanı vermiş olur?",
          ["Tullantıları təkrar istifadə edərək qoruyur", "Sinifdə daha çox zibil yaradır", "Meşədəki bütün ağacları kəsir", "Ətraf mühitə heç bir faydası yoxdur"],
          "Tullantıları təkrar istifadə edərək qoruyur",
          "Boş qutulardan yeni əşya düzəltmək təkrar emal (təbiəti qorumaq) nümunəsidir.", "təhlil"),
        q(t5, "3-2.2.4", "IV", "multiple_choice",
          "Sizcə, 'ən mühüm ixtira' mövzusunda müzakirədə nə üçün iki şagird fərqli ixtiranı seçə bilər?",
          ["Çünki biri mətni səhv oxuyub", "Çünki hər ixtira fərqli sahəni asanlaşdırıb", "Çünki dünyada yalnız 1 ixtira var", "Bunun heç bir xüsusi səbəbi yoxdur"],
          "Çünki hər ixtira fərqli sahəni asanlaşdırıb",
          "PISA tipli suallarda əsaslandırma önəmlidir: fərqli baxışlar düzgün arqumentlə əsaslandırıla bilər.", "qiymətləndirmə"),
    ])

    # ── BÖLMƏ 6: UNUDULMAZ QƏHRƏMANLAR (12 sual) ──────────────────────────────
    t6 = "6. Unudulmaz qəhrəmanlar"
    p_qehreman = (
        "Mətn:\n"
        "Xalqımız öz igid övladlarını heç vaxt unutmur. Onların adına məktəblər, küçələr verilir, xatirə lövhələri qoyulur. "
        "Qəhrəmanlar təkcə döyüş meydanında deyil, sülh dövründə də insanların həyatını xilas edəndə, vətənə ləyaqətlə xidmət edəndə öz hünərlərini göstərirlər."
    )
    items.extend([
        q(t6, "3-1.1.1", "I", "multiple_choice",
          f"{p_qehreman}\n\nXalq qəhrəmanların xatirəsini necə yaşadır?",
          ["Onların adını tez unudur", "Adlarına məktəb və küçələr verir", "Adlarını bütün kitablardan silir", "Xatirələri üçün heç nə etmir"],
          "Adlarına məktəb və küçələr verir",
          "Mətndə məktəb, küçə adları və xatirə lövhələri qeyd olunub.", "bilmə"),
        q(t6, "3-2.2.2", "II", "multiple_choice",
          f"{p_qehreman}\n\nMətnə görə sülh dövründə qəhrəmanlıq nədir?",
          ["Yalnız idman yarışı qazanmaq", "İnsanların həyatını xilas etmək", "Bütün günü evdə dincəlmək", "Uzaq ölkələrə səyahətə getmək"],
          "İnsanların həyatını xilas etmək",
          "Həyat xilas etmək (məs. yanğınsöndürən, həkim) sülh dövrü qəhrəmanlığıdır.", "anlama"),
        q(t6, "3-2.1.1", "I", "multiple_choice",
          "Şəkilə (Vətən Qəhrəmanları — Şərəf Lövhəsi) baxın. Müsabiqəyə işləri son nə vaxta qədər təqdim etmək olar?",
          ["10 Oktyabr saat 12:00", "20 Noyabr saat 14:00", "15 Dekabr saat 18:00", "Müddət göstərilməyib"],
          "20 Noyabr saat 14:00",
          "Elan lövhəsində 'Son tarix: 20 Noyabr saat 14:00-a qədər' yazılıb.", "bilmə", "qehreman"),
        q(t6, "3-2.2.2", "II", "multiple_choice",
          "Şəkilə (Vətən Qəhrəmanları — Şərəf Lövhəsi) görə, şagirdlər təqdimatı hansı formada hazırlaya bilərlər?",
          ["Yalnız şeir əzbərləməklə", "Qısa mətn (1 səhifə) və ya şəkil-plakat formasında", "Yalnız video çəkməklə", "10 səhifəlik kitab yazmaqla"],
          "Qısa mətn (1 səhifə) və ya şəkil-plakat formasında",
          "Lövhədə 'Qısa mətn (1 səhifə) və ya şəkil-plakat' qeyd edilib.", "anlama", "qehreman"),
        q(t6, "3-2.2.3", "III", "multiple_choice",
          "Şəkilə (Vətən Qəhrəmanları — Şərəf Lövhəsi) əsasən, bir şagird təqdimatda ən yüksək bal almaq üçün nələrə diqqət etməlidir?",
          ["Yalnız rəngli kağız almağa", "Faktların dəqiqliyinə, səlis nitqə və tərtibata", "Mətni çox uzun yazmağa", "Təqdimatı gecikdirməyə"],
          "Faktların dəqiqliyinə, səlis nitqə və tərtibata",
          "Qiymətləndirmə meyarları lövhənin son sətrində açıq göstərilib.", "təhlil", "qehreman"),
        q(t6, "3-2.2.4", "IV", "multiple_choice",
          "Şəkilə (Vətən Qəhrəmanları — Şərəf Lövhəsi) görə, əgər şagirdin plakatı çox gözəldir, amma tarixlər səhv yazılıbsa, qiymətləndirmədə nə baş verər?",
          ["Mütləq ən yüksək tam bal alar", "Fakt dəqiqliyi meyarından balı düşər", "Müsabiqədən tamamilə kənarlaşdırılar", "Heç kim bu səhvlərə fikir verməz"],
          "Fakt dəqiqliyi meyarından balı düşər",
          "Çünki üç əsas meyardan biri 'faktların dəqiqliyi'dir.", "qiymətləndirmə", "qehreman"),
        q(t6, "3-4.1.2", "II", "multiple_choice",
          "'İgid döyüşdə bəlli olar' atalar sözündə 'bəlli olar' ifadəsinin mənası nədir?",
          ["Gizlənər", "Tanınar, üzə çıxar", "Qorxar", "Unudular"],
          "Tanınar, üzə çıxar",
          "'Bəlli olmaq' aydın olmaq, özünü göstərmək, tanınmaq deməkdir.", "tətbiq"),
        q(t6, "3-4.1.1", "I", "short_answer",
          "'Hünər' sözünə yaxın mənalı bir söz yazın (məs: igidlik / qəhrəmanlıq / cəsarət).",
          None, "igidlik",
          "Hünər — igidlik, mərdlik, cəsarət deməkdir.", "bilmə"),
        q(t6, "3-4.2.1", "II", "true_false",
          "'Qəhrəman' sözü 'kim?' sualına cavab verdiyi üçün isimdir. Doğrudurmu?",
          ["Doğru", "Yanlış"],
          "Doğru",
          "Şəxs bildirən 'qəhrəman' sözü kim? sualına cavab verən isimdir.", "bilmə"),
        q(t6, "3-2.2.3", "III", "multiple_choice",
          "Mətn:\n'2020-ci ilin Vətən müharibəsində xalqımız bir yumruq kimi birləşdi. Əsgərlərimizin cəsarəti və arxa cəbhənin dəstəyi böyük Zəfəri gətirdi.'\n'Bir yumruq kimi birləşdi' ifadəsi nəyi bildirir?",
          ["Hamının bir-birinə küsülü olduğunu", "Xalqın tam birlik və həmrəylik göstərdiyini", "İdman yarışını", "Qışın gəldiyini"],
          "Xalqın tam birlik və həmrəylik göstərdiyini",
          "Bu frazeoloji birləşmə sıx birlik və həmrəylik mənasını daşıyır.", "təhlil"),
        q(t6, "3-4.2.2", "III", "multiple_choice",
          "Hansı cümlədə durğu işarəsi DÜZGÜN qoyulub?",
          ["Qəhrəmanlar heç vaxt unudulmur?", "Vətəni sevmək hər birimizin borcudur.", "Əsgərlər marş oxuyurdular!", "Bu abidə nə vaxt tikilib."],
          "Vətəni sevmək hər birimizin borcudur.",
          "Nəqli cümlənin sonunda nöqtə (.) qoyulur.", "tətbiq"),
        q(t6, "3-2.2.4", "IV", "multiple_choice",
          "'El igidləri ilə tanınar' fikrini məktəb həyatına necə tətbiq etmək olar?",
          ["Yalnız dərsdən tez-tez qaçmaqla", "Yaxşı oxumaq və məktəbi təmsil etməklə", "Başqa şagirdlərə mane olmaqla", "Heç bir fəaliyyət göstərməməklə"],
          "Yaxşı oxumaq və məktəbi təmsil etməklə",
          "Hər kəs öz sahəsində çalışqanlığı və dürüstlüyü ilə elinə-obasına şərəf gətirir.", "qiymətləndirmə"),
    ])

    # ── BÖLMƏ 7: ODLAR YURDU (12 sual) ───────────────────────────────────────
    t7 = "7. Odlar yurdu"
    p_musiqi = (
        "Mətn:\n"
        "Azərbaycan musiqisi dünyada tar, kamança və muğam sənəti ilə tanınır. Muğamlarımızda vətən sevgisi, təbiətin gözəlliyi və insan duyğuları əks olunur. "
        "Üzeyir Hacıbəyli milli musiqimizlə dünya musiqisini birləşdirərək Şərqdə ilk operanı yaratmışdır."
    )
    items.extend([
        q(t7, "3-1.1.1", "I", "multiple_choice",
          f"{p_musiqi}\n\nŞərqdə ilk operanı kim yaratmışdır?",
          ["Nizami Gəncəvi", "Üzeyir Hacıbəyli", "Səməd Vurğun", "Məmməd Araz"],
          "Üzeyir Hacıbəyli",
          "Mətndə Üzeyir Hacıbəylinin Şərqdə ilk operanı yaratdığı qeyd edilib.", "bilmə"),
        q(t7, "3-2.2.2", "II", "multiple_choice",
          f"{p_musiqi}\n\nMətndə hansı milli musiqi alətlərinin adı çəkilir?",
          ["Piano və skripka", "Tar və kamança", "Gitara və baraban", "Fleyta"],
          "Tar və kamança",
          "İlk cümlədə tar və kamança qeyd olunub.", "anlama"),
        q(t7, "3-2.1.1", "I", "multiple_choice",
          "Şəkilə (Qız Qalası — Tarixi İnfoqrafika) baxın. Qız Qalasının hündürlüyü təxminən neçə metrdir?",
          ["15 metr", "29,5 metr", "50 metr", "8 metr"],
          "29,5 metr",
          "İnfoqrafikada 'Hündürlüyü: Təxminən 29,5 metr' yazılıb.", "bilmə", "odlar"),
        q(t7, "3-2.2.2", "II", "multiple_choice",
          "Şəkilə (Qız Qalası — Tarixi İnfoqrafika) görə, qala neçənci ildən UNESCO Dünya İrsi siyahısındadır?",
          ["1990-cı ildən", "2000-ci ildən", "2010-cu ildən", "2020-ci ildən"],
          "2000-ci ildən",
          "İnfoqrafikada 2000-ci il qeyd olunub.", "anlama", "odlar"),
        q(t7, "3-2.2.3", "III", "multiple_choice",
          "Şəkilə (Qız Qalası — Tarixi İnfoqrafika) əsasən, niyə qalanın divarları aşağı hissədə (5 m) yuxarıdan (4 m) daha qalındır?",
          ["Ağırlığı daşımaq və müdafiə üçün", "Yuxarıda daşlar çatmadığı üçün", "Ustalar təsadüfən belə tikdiyi üçün", "Qapı yuxarı mərtəbədə olduğu üçün"],
          "Ağırlığı daşımaq və müdafiə üçün",
          "Tikinti baxımından bünövrə və aşağı divarlar daha möhkəm və qalın tikilir.", "təhlil", "odlar"),
        q(t7, "3-2.2.4", "IV", "short_answer",
          "Şəkilə (Qız Qalası — Tarixi İnfoqrafika) əsasən, Qız Qalası neçə mərtəbədən ibarətdir? (Rəqəmlə yazın)",
          None, "8",
          "İnfoqrafikada '8 mərtəbədən ibarətdir' yazılıb.", "bilmə", "odlar"),
        q(t7, "3-2.2.1", "II", "multiple_choice",
          "Mətn:\n'Azərbaycan qədimdən Odlar yurdu adlanır. Bu ad ölkəmizdə yer altından çıxan təbii odlarla və xalqımızın qonaqpərvər, isti qəlbi ilə bağlıdır.'\nÖlkəmizin 'Odlar yurdu' adlanmasının səbəblərindən biri nədir?",
          ["Yalnız yayda isti olması", "Yer altından çıxan təbii odlar", "Qarın yağmaması", "Bütün evlərdə soba olması"],
          "Yer altından çıxan təbii odlar",
          "Mətndə təbii odlar (məs. Yanardağ) əsas səbəb kimi göstərilir.", "anlama"),
        q(t7, "3-4.1.1", "I", "true_false",
          "'Göyçə gölü', 'Qız qalası' kimi xüsusi coğrafi və abidə adlarının ilk hərfi böyük yazılır. Doğrudurmu?",
          ["Doğru", "Yanlış"],
          "Doğru",
          "Xüsusi adlar həmişə böyük hərflə başlanır.", "bilmə"),
        q(t7, "3-4.1.2", "II", "multiple_choice",
          "'Uca dağların zirvəsi qarla örtülü idi' cümləsində 'uca' sözünün yaxın mənalı qarşılığı hansıdır?",
          ["Alçaq", "Hündür", "Dar", "Qısa"],
          "Hündür",
          "Uca = hündür, yüksək.", "tətbiq"),
        q(t7, "3-4.2.1", "II", "multiple_choice",
          "'Qala divarları möhkəmdir' cümləsində 'möhkəm' sözü hansı suala cavab verir?",
          ["Nə?", "Necə?", "Nə edir?", "Neçə?"],
          "Necə?",
          "'Möhkəm' əlamət bildirən sifətdir (necə?).", "tətbiq"),
        q(t7, "3-2.2.3", "III", "multiple_choice",
          "Azərbaycan qalaları (Gülüstan, Bərdə, Çıraqqala) əsasən yüksək dağların başında və ya strateji keçidlərdə tikilirdi. Bunun əsas səbəbi nə idi?",
          ["Ətrafı izləmək və müdafiə olunmaq", "Sadəcə küləkdən qorunmaq", "Yaxınlıqda balıq tutmaq", "Yalnız şəkil çəkdirmək"],
          "Ətrafı izləmək və müdafiə olunmaq",
          "Yüksəklikdə tikilən qalalar müşahidə və müdafiə üstünlüyü verirdi.", "təhlil"),
        q(t7, "3-2.2.4", "IV", "multiple_choice",
          "Sinfinizdə 'Odlar yurdu' albomu hazırlayırsınız. Hansı başlıqlar bu albomun məzmununa tam uyğun olar?",
          ["Kompüter oyunları və cizgi filmləri", "Qız qalası və milli musiqimiz", "Antarktida heyvanlarının həyatı", "Müasir avtomobil markaları"],
          "Qız qalası və milli musiqimiz",
          "Albom Azərbaycanın tarixi, musiqisi və abidələrini əhatə etməlidir.", "qiymətləndirmə"),
    ])

    # ── BÖLMƏ 8: HİKMƏT XƏZİNƏSİ (12 sual) ──────────────────────────────────
    t8 = "8. Hikmət xəzinəsi"
    p_emek = (
        "Mətn:\n"
        "Bağban yaşlı olmasına baxmayaraq hər səhər bağçasına yeni tinglər əkirdi. Yoldan keçən bir gənc soruşdu: "
        "'Baba, bu ağacların meyvəsini yeyə biləcəksənmi?' Bağban gülümsəyib cavab verdi: "
        "'Bizdən əvvəlkilər əkdilər, biz yedik; indi biz əkirik ki, bizdən sonrakılar yesinlər.'"
    )
    items.extend([
        q(t8, "3-1.1.1", "I", "multiple_choice",
          f"{p_emek}\n\nBağban hər səhər nə işlə məşğul olurdu?",
          ["Yalnız dincəlirdi", "Bağçasına yeni tinglər əkirdi", "Kitab satırdı", "Balıq tuturdu"],
          "Bağçasına yeni tinglər əkirdi",
          "Mətnin ilk cümləsində bağbanın yeni tinglər əkdiyi yazılıb.", "bilmə"),
        q(t8, "3-2.2.2", "II", "multiple_choice",
          f"{p_emek}\n\nBağbanın sözlərindən hansı hikmətli nəticə çıxır?",
          ["İnsan yalnız özü üçün yaşamalıdır", "İnsan gələcək nəsillərə də faydalı işlər qoymalıdır", "Yaşlılar işləməməlidir", "Ağac əkmək faydasızdır"],
          "İnsan gələcək nəsillərə də faydalı işlər qoymalıdır",
          "Bağban xeyirxahlığın və əməyin nəsildən-nəslə ötürüldüyünü göstərir.", "anlama"),
        q(t8, "3-2.1.1", "I", "multiple_choice",
          "Şəkilə (3B Sinfinin 'Əmək və Oxu' Həftəlik Planı) baxın. Atalar sözləri dəftərinə 3 yeni nümunə hansı gün yazılacaq?",
          ["Bazar ertəsi", "Çərşənbə axşamı", "Cümə axşamı", "Cümə"],
          "Çərşənbə axşamı",
          "Cədvəldə 'Çərşənbə axşamı: Atalar sözləri dəftərinə 3 yeni nümunə yazmaq' yazılıb.", "bilmə", "hikmet"),
        q(t8, "3-2.2.2", "II", "multiple_choice",
          "Şəkilə (3B Sinfinin 'Əmək və Oxu' Həftəlik Planı) görə, cümə axşamı görüləcək işin əsas mövzusu nədir?",
          ["Güllərə qulluq", "Birlikdə güc var", "Kitab rəfi", "Nağıl oxumaq"],
          "Birlikdə güc var",
          "Cümə axşamı qrup işi kimi 'Birlikdə güc var' divar qəzeti hazırlamaq nəzərdə tutulub.", "anlama", "hikmet"),
        q(t8, "3-2.2.3", "III", "multiple_choice",
          "Şəkilə (3B Sinfinin 'Əmək və Oxu' Həftəlik Planı) əsasən, bu plan şagirdlərdə hansı iki bacarığı EYNİ VAXTDA inkişaf etdirir?",
          ["Əməksevərlik və oxu mədəniyyəti", "Yalnız riyazi hesablama", "Yalnız idman", "Yalnız rəsm"],
          "Əməksevərlik və oxu mədəniyyəti",
          "Planın hər günündə həm praktik əmək (güllərə qulluq, rəf yığmaq, qəzet), həm də oxu/yazı tapşırığı var.", "təhlil", "hikmet"),
        q(t8, "3-2.2.4", "IV", "multiple_choice",
          "Şəkilə (3B Sinfinin 'Əmək və Oxu' Həftəlik Planı) görə, niyə cümə günü 'Həftənin yekunu və oxunan əsərlərin təqdimatı' qoyulub?",
          ["Görülən işləri paylaşmaq üçün", "Dərsə ümumiyyətlə gəlməmək üçün", "Yalnız rəsm çəkmək üçün", "Bütün günü istirahət etmək üçün"],
          "Görülən işləri paylaşmaq üçün",
          "Yekun təqdimat məsuliyyəti və öyrənilənlərin möhkəmlənməsini təmin edir.", "qiymətləndirmə", "hikmet"),
        q(t8, "3-2.2.1", "II", "multiple_choice",
          "Mətn:\n'Molla Nəsrəddin qonşusuna dedi: Qonşu, sözün düzünü zarafatla deyəndə həm insan incimir, həm də dərs çıxarır.'\nBu fikir bölmənin hansı mövzusuna uyğundur?",
          ["Təbii fəlakətlər", "Yumor və hikmət", "Qəribə heyvanlar", "Tarixi qalalar"],
          "Yumor və hikmət",
          "Molla Nəsrəddin lətifələri yumor və hikmətin birləşməsidir.", "anlama"),
        q(t8, "3-4.1.2", "II", "short_answer",
          "'Zəhmət çəkməyən bal yeməz' atalar sözündə 'zəhmət' sözü nə deməkdir? (Bir sözlə: əmək / iş)",
          None, "əmək",
          "Zəhmət — əmək, çalışma, iş deməkdir.", "tətbiq"),
        q(t8, "3-4.1.1", "I", "true_false",
          "'Tək əldən səs çıxmaz' atalar sözü birlik və əməkdaşlığın vacibliyini bildirir. Doğrudurmu?",
          ["Doğru", "Yanlış"],
          "Doğru",
          "Birgə işlədikdə çətin işlər də asanlaşır.", "bilmə"),
        q(t8, "3-4.2.1", "II", "multiple_choice",
          "'Çalışqan şagirdlər böyük uğur qazanırlar' cümləsində 'uğur' sözünün antonimi hansıdır?",
          ["Müvəffəqiyyət", "Uğursuzluq", "Sevinc", "Zəhmət"],
          "Uğursuzluq",
          "Uğur sözünün əks mənası uğursuzluqdur.", "tətbiq"),
        q(t8, "3-2.2.3", "III", "multiple_choice",
          "Atalar sözünü tamamlayın: 'İşləməyən ...'",
          ["... dişləməz.", "... gülər.", "... qalib gələr.", "... oxuyar."],
          "... dişləməz.",
          "Məşhur atalar sözü: 'İşləməyən dişləməz' — əməksevərliyə çağırışdır.", "bilmə"),
        q(t8, "3-2.2.4", "IV", "multiple_choice",
          "Nə üçün xalqımız hikmətli fikirləri uzun mətnlər əvəzinə qısa 'atalar sözləri' şəklində yaşadıb?",
          ["Qısa olduğu üçün yadda asan qalır", "Kağız olmadığı üçün yazmırdılar", "Uzun sözləri heç kim bilmirdi", "Yalnız kiçik uşaqlar üçün idi"],
          "Qısa olduğu üçün yadda asan qalır",
          "Atalar sözləri az sözlə dərin məna ifadə edən xalq hikmətidir.", "qiymətləndirmə"),
    ])

    return items


def main():
    service_key = read_service_role_key()
    image_urls: dict[str, str] = {}

    print("1) Uploading 8 PISA infographic SVGs to Supabase Storage...")
    for key, (fname, svg) in INFOGRAPHICS.items():
        public_url = upload_svg(fname, svg, service_key)
        image_urls[key] = public_url
        print(f"   ✓ {key} -> {public_url}")

    questions = build_100_questions()
    assert len(questions) == 100, f"Expected 100 questions, got {len(questions)}"
    print(f"2) Prepared {len(questions)} questions. Building SQL insert...")

    sql_values = []
    for item in questions:
        qid = str(uuid.uuid4())
        img_url = image_urls[item["image_key"]] if item["image_key"] else None
        opts_json = json.dumps(item["options"], ensure_ascii=False) if item["options"] else None
        tags_arr = "ARRAY[" + ",".join("'" + t.replace("'", "''") + "'" for t in item["tags"]) + "]::text[]"

        def sql_str(v: str | None) -> str:
            if v is None:
                return "NULL"
            return "'" + v.replace("'", "''") + "'"

        sql_values.append(
            f"({sql_str(qid)}, {sql_str(ADMIN_USER_ID)}, {sql_str(SUBJECT)}, {sql_str(GRADE)}, "
            f"{sql_str(item['topic'])}, {sql_str(item['topic'])}, {sql_str(item['curriculum_standard'])}, "
            f"{sql_str(item['difficulty_level'])}, {sql_str(item['difficulty'])}, {item['weight']}, "
            f"{sql_str(item['question_type'])}, {sql_str(item['question_text'])}, "
            f"{sql_str(opts_json) + '::jsonb' if opts_json else 'NULL'}, "
            f"{sql_str(item['correct_answer'])}, {sql_str(item['explanation'])}, "
            f"{sql_str(item['bloom_level'])}, {sql_str(img_url)}, {tags_arr}, true)"
        )

    sql = (
        "INSERT INTO question_bank ("
        "id, user_id, subject, grade, topic, category, curriculum_standard, "
        "difficulty_level, difficulty, weight, question_type, question_text, "
        "options, correct_answer, explanation, bloom_level, question_image_url, tags, feedback_enabled"
        ") VALUES\n" + ",\n".join(sql_values) + ";\n"
    )

    sql_path = "/tmp/insert_grade3_pisa_az.sql"
    with open(sql_path, "w", encoding="utf-8") as f:
        f.write(sql)

    cmd = ["docker", "exec", "-i", "supabase-db", "psql", "-U", "postgres", "-d", "postgres"]
    proc = subprocess.run(cmd, input=sql, text=True, capture_output=True, check=True)
    print("3) PostgreSQL insert output:", proc.stdout.strip())


if __name__ == "__main__":
    main()
