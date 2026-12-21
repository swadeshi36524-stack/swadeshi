/* ==========================================================================
   Swadeshi Natural Products — shared Hindi i18n for the informational pages
   (About Us / Achievements / Our Goals) and the Events page.

   Mirrors the storefront's translation approach (index.html) so the language
   toggle behaves identically everywhere: an English→Hindi dictionary keyed by
   the exact English string, a full-DOM text walker, and a MutationObserver
   that keeps dynamically rendered content (event cards, registration modal…)
   translated. The chosen language is persisted in the same localStorage key
   used by the storefront so it stays consistent across every page.
   ========================================================================== */
(function () {
  'use strict';

  var LANGUAGE_KEY = 'swadeshi_language';
  var currentLanguage = localStorage.getItem(LANGUAGE_KEY) || 'en';

  /* ------------------------------------------------------------------ *
   *  English → Hindi dictionary. Keys are the exact English strings      *
   *  (whitespace is normalised before lookup).                           *
   * ------------------------------------------------------------------ */
  var HI = {
    /* ── Announcement bar ─────────────────────────────────────────── */
    'Free delivery on orders above ₹499 | Use code NATURAL10 for 10% off your first order': '₹499 से ऊपर के ऑर्डर पर मुफ्त डिलीवरी | पहले ऑर्डर पर 10% छूट के लिए NATURAL10 कोड लगाएं',

    /* ── Header / navigation / footer ─────────────────────────────── */
    'Home': 'होम',
    'About Us': 'हमारे बारे में',
    'Achievements': 'उपलब्धियाँ',
    'Our Goals': 'हमारे लक्ष्य',
    'Contact Us': 'संपर्क करें',
    'Shop Now': 'अभी खरीदें',
    'Menu': 'मेनू',
    'Categories': 'श्रेणियाँ',
    'Quick Links': 'त्वरित लिंक',
    'Home Care': 'होम केयर',
    'Cosmetics': 'कॉस्मेटिक्स',
    'Ready to Eat': 'रेडी टू ईट',
    'Medicine': 'औषधि',
    'Pickle & Jam': 'अचार और जैम',
    'Privacy Policy': 'गोपनीयता नीति',
    'Click here for location': 'स्थान के लिए यहाँ क्लिक करें',
    'WhatsApp': 'व्हाट्सएप',
    '© 2024 Swadeshi Natural Products. All rights reserved.': '© 2024 स्वदेशी नेचुरल प्रोडक्ट्स। सर्वाधिकार सुरक्षित।',
    'Made with 🌿 in India': 'भारत में 🌿 के साथ बनाया गया',
    "Bringing nature's best to your doorstep. Organic, honest, and made with love for your family's health.": 'प्रकृति का सर्वश्रेष्ठ आपके द्वार पर। आपके परिवार के स्वास्थ्य के लिए ऑर्गेनिक, ईमानदार और प्यार से बनाया गया।',
    'Rooted in Tradition. Inspired by Nature. Committed to Health.': 'परंपरा में निहित। प्रकृति से प्रेरित। स्वास्थ्य के लिए प्रतिबद्ध।',

    /* ── About page ───────────────────────────────────────────────── */
    'About Swadeshi Natural Products': 'स्वदेशी नेचुरल प्रोडक्ट्स के बारे में',
    'Complete Healthy Grocery Store for the Whole Family': 'पूरे परिवार के लिए संपूर्ण स्वस्थ किराना स्टोर',
    'Who We Are': 'हम कौन हैं',
    'SWADESHI NATURAL PRODUCTS is a Hyderabad-based natural food and traditional lifestyle enterprise committed to bringing wholesome, traditionally processed and responsibly sourced food products to every household.': 'स्वदेशी नेचुरल प्रोडक्ट्स हैदराबाद स्थित एक प्राकृतिक खाद्य और पारंपरिक जीवनशैली उद्यम है, जो हर घर तक पौष्टिक, पारंपरिक रूप से प्रसंस्कृत और जिम्मेदारी से प्राप्त खाद्य उत्पाद पहुँचाने के लिए प्रतिबद्ध है।',
    "Built on the philosophy of reconnecting people with India's ancient food wisdom, we believe in preserving traditional food practices, encouraging natural farming and making quality natural products accessible to modern families.": 'लोगों को भारत के प्राचीन खाद्य ज्ञान से जोड़ने के दर्शन पर आधारित, हम पारंपरिक खाद्य पद्धतियों को संरक्षित करने, प्राकृतिक खेती को प्रोत्साहित करने और गुणवत्तापूर्ण प्राकृतिक उत्पादों को आधुनिक परिवारों के लिए सुलभ बनाने में विश्वास रखते हैं।',
    'Our journey is inspired by the belief that good health begins with good food. We aim to bridge the gap between farmers who practise natural farming and consumers who seek better-quality food for their families.': 'हमारी यात्रा इस विश्वास से प्रेरित है कि अच्छा स्वास्थ्य अच्छे भोजन से शुरू होता है। हमारा उद्देश्य प्राकृतिक खेती करने वाले किसानों और अपने परिवारों के लिए बेहतर गुणवत्ता वाला भोजन चाहने वाले उपभोक्ताओं के बीच की दूरी को कम करना है।',
    'From traditional rice varieties and wholesome grains to cold-pressed oils, pulses, dry fruits and natural lifestyle products, we bring together a range of products that reflect our commitment to traditional food culture and responsible sourcing.': 'पारंपरिक चावल की किस्मों और पौष्टिक अनाज से लेकर कोल्ड-प्रेस्ड तेल, दालें, सूखे मेवे और प्राकृतिक जीवनशैली उत्पादों तक, हम ऐसे उत्पादों की एक श्रृंखला प्रस्तुत करते हैं जो पारंपरिक खाद्य संस्कृति और जिम्मेदार सोर्सिंग के प्रति हमारी प्रतिबद्धता को दर्शाते हैं।',
    'At Swadeshi Natural Products, we are not just building a grocery business; we are working towards a lifestyle that values nature, tradition, quality and conscious living.': 'स्वदेशी नेचुरल प्रोडक्ट्स में हम केवल एक किराना व्यवसाय नहीं बना रहे हैं; हम ऐसी जीवनशैली की दिशा में कार्य कर रहे हैं जो प्रकृति, परंपरा, गुणवत्ता और सजग जीवन को महत्व देती है।',
    'Meet Our Founder': 'हमारे संस्थापक से मिलें',
    'Founder – Swadeshi Natural Products': 'संस्थापक – स्वदेशी नेचुरल प्रोडक्ट्स',
    'Bhandary Raju Shetty': 'भंडारी राजू शेट्टी',
    'Coming from a rural background near Mantralayam, Raju Shetty developed a deep appreciation for agriculture, traditional Indian food practices and nature.': 'मंत्रालयम के निकट एक ग्रामीण पृष्ठभूमि से आने वाले राजू शेट्टी ने कृषि, पारंपरिक भारतीय खाद्य पद्धतियों और प्रकृति के प्रति गहरी समझ विकसित की।',
    'His professional journey across accounting, retail management, financial services, natural farming awareness and traditional wellness gradually shaped his understanding of traditional food systems and natural living.': 'लेखांकन, खुदरा प्रबंधन, वित्तीय सेवाओं, प्राकृतिक खेती जागरूकता और पारंपरिक स्वास्थ्य के क्षेत्रों में उनकी व्यावसायिक यात्रा ने धीरे-धीरे पारंपरिक खाद्य प्रणालियों और प्राकृतिक जीवन के प्रति उनकी समझ को आकार दिया।',
    'His exposure to indigenous cow-based practices, Subhash Palekar Natural Farming and Panchagavya further strengthened his interest in promoting traditional agricultural knowledge and healthier lifestyles.': 'देशी गोवंश आधारित पद्धतियों, सुभाष पालेकर प्राकृतिक खेती और पंचगव्य के संपर्क ने पारंपरिक कृषि ज्ञान और स्वस्थ जीवनशैली को बढ़ावा देने में उनकी रुचि को और मजबूत किया।',
    "Driven by his belief in India's traditional wisdom and the importance of responsible food choices, he established Swadeshi Natural Products with an objective to connect natural farmers and consumers while encouraging sustainable living.": 'भारत के पारंपरिक ज्ञान और जिम्मेदार खाद्य विकल्पों के महत्व में अपने विश्वास से प्रेरित होकर, उन्होंने प्राकृतिक किसानों और उपभोक्ताओं को जोड़ने तथा टिकाऊ जीवन को प्रोत्साहित करने के उद्देश्य से स्वदेशी नेचुरल प्रोडक्ट्स की स्थापना की।',
    "His vision continues to guide the company's journey towards making wholesome groceries and natural products accessible to families.": 'उनकी दृष्टि कंपनी की यात्रा को पौष्टिक किराना और प्राकृतिक उत्पादों को परिवारों के लिए सुलभ बनाने की दिशा में मार्गदर्शन करती रहती है।',
    'Our Philosophy': 'हमारा दर्शन',
    'What We Believe In': 'हम किसमें विश्वास रखते हैं',
    'Purity & Quality': 'शुद्धता और गुणवत्ता',
    'We believe that quality begins with responsible sourcing, careful selection and a commitment to product integrity.': 'हमारा मानना है कि गुणवत्ता जिम्मेदार सोर्सिंग, सावधानीपूर्वक चयन और उत्पाद की अखंडता के प्रति प्रतिबद्धता से शुरू होती है।',
    'Nature First': 'प्रकृति सर्वप्रथम',
    'We encourage environmentally responsible agricultural practices and a closer connection with nature.': 'हम पर्यावरण के प्रति जिम्मेदार कृषि पद्धतियों और प्रकृति से गहरे जुड़ाव को प्रोत्साहित करते हैं।',
    'Farmer Empowerment': 'किसान सशक्तिकरण',
    'We believe in supporting natural farmers, rural producers and traditional agricultural communities.': 'हम प्राकृतिक किसानों, ग्रामीण उत्पादकों और पारंपरिक कृषि समुदायों के समर्थन में विश्वास रखते हैं।',
    'Customer Trust': 'ग्राहक विश्वास',
    'We value transparency, customer satisfaction, education and long-term relationships with every household we serve.': 'हम पारदर्शिता, ग्राहक संतुष्टि, जागरूकता और अपने प्रत्येक सेवित परिवार के साथ दीर्घकालिक संबंधों को महत्व देते हैं।',
    'Indian Heritage': 'भारतीय विरासत',
    "We believe in preserving India's traditional food knowledge, indigenous agricultural practices and cultural heritage.": 'हम भारत के पारंपरिक खाद्य ज्ञान, देशी कृषि पद्धतियों और सांस्कृतिक विरासत को संरक्षित करने में विश्वास रखते हैं।',
    'Social Responsibility': 'सामाजिक उत्तरदायित्व',
    'We aspire to contribute towards healthier communities through awareness, education and responsible business practices.': 'हम जागरूकता, शिक्षा और जिम्मेदार व्यावसायिक पद्धतियों के माध्यम से स्वस्थ समुदायों में योगदान देने की आकांक्षा रखते हैं।',
    'Company at a Glance': 'एक नज़र में कंपनी',
    'Business Name': 'व्यवसाय का नाम',
    'Founder': 'संस्थापक',
    'Location': 'स्थान',
    'Kukatpally, Hyderabad, Telangana': 'कुकटपल्ली, हैदराबाद, तेलंगाना',
    'Industry': 'उद्योग',
    'Natural Foods, Groceries & Traditional Wellness': 'प्राकृतिक खाद्य, किराना और पारंपरिक स्वास्थ्य',
    'Business Model': 'व्यवसाय मॉडल',
    'Retail, Online, Wholesale & Distribution': 'खुदरा, ऑनलाइन, होलसेल और वितरण',
    'Previously Reported Annual Turnover': 'पूर्व में रिपोर्ट किया गया वार्षिक कारोबार',
    '₹3.5 Crore': '₹3.5 करोड़',
    'Future Annual Sales Target': 'भविष्य का वार्षिक बिक्री लक्ष्य',
    '₹100 Crore': '₹100 करोड़',
    'Contact Numbers': 'संपर्क नंबर',
    'Our Promise': 'हमारा वादा',
    'We remain committed to bringing traditional food wisdom closer to modern households.': 'हम पारंपरिक खाद्य ज्ञान को आधुनिक घरों के और करीब लाने के लिए प्रतिबद्ध हैं।',
    'Every step we take is guided by our belief in nature, responsible sourcing, farmer support and customer trust.': 'हमारा प्रत्येक कदम प्रकृति, जिम्मेदार सोर्सिंग, किसान समर्थन और ग्राहक विश्वास में हमारे विश्वास से निर्देशित होता है।',
    'Swadeshi Natural Products – Bringing Tradition, Nature and Goodness Together.': 'स्वदेशी नेचुरल प्रोडक्ट्स – परंपरा, प्रकृति और अच्छाई को साथ लाते हुए।',
    'Explore Natural Living': 'प्राकृतिक जीवन को जानें',
    'Discover our collection of natural and traditionally processed products for your family.': 'अपने परिवार के लिए हमारे प्राकृतिक और पारंपरिक रूप से प्रसंस्कृत उत्पादों का संग्रह देखें।',

    /* ── Achievements page ────────────────────────────────────────── */
    'Our Journey': 'हमारी यात्रा',
    'Our Journey & Achievements': 'हमारी यात्रा और उपलब्धियाँ',
    'Every Milestone Tells a Story of Experience, Learning and Commitment.': 'प्रत्येक पड़ाव अनुभव, सीख और प्रतिबद्धता की कहानी कहता है।',
    'The journey of Swadeshi Natural Products is built on years of professional experience, entrepreneurial learning, traditional knowledge and a passion for natural living.': 'स्वदेशी नेचुरल प्रोडक्ट्स की यात्रा वर्षों के व्यावसायिक अनुभव, उद्यमशील सीख, पारंपरिक ज्ञान और प्राकृतिक जीवन के प्रति जुनून पर आधारित है।',
    'From early experiences in the grocery and financial sectors to learning about natural farming and traditional agricultural practices, every milestone has contributed to shaping our vision.': 'किराना और वित्तीय क्षेत्रों के शुरुआती अनुभवों से लेकर प्राकृतिक खेती और पारंपरिक कृषि पद्धतियों को सीखने तक, प्रत्येक पड़ाव ने हमारी दृष्टि को आकार देने में योगदान दिया है।',
    'We believe that meaningful growth is not measured only by business success, but also by the knowledge we gain, the communities we reach and the positive contributions we aspire to make.': 'हम मानते हैं कि सार्थक विकास केवल व्यावसायिक सफलता से नहीं, बल्कि हमें प्राप्त ज्ञान, हमारे द्वारा जुड़े समुदायों और हम जो सकारात्मक योगदान देने की आकांक्षा रखते हैं, उससे भी मापा जाता है।',
    'Our Journey Through the Years': 'वर्षों की हमारी यात्रा',
    'Building Professional Foundations': 'व्यावसायिक आधार का निर्माण',
    'Rice Mill – Accounts and Cash Manager.': 'चावल मिल – लेखा एवं नकद प्रबंधक।',
    'The beginning of a professional journey involving accounting, financial management and exposure to the traditional rice and agricultural business.': 'लेखांकन, वित्तीय प्रबंधन और पारंपरिक चावल एवं कृषि व्यवसाय के अनुभव से जुड़ी व्यावसायिक यात्रा की शुरुआत।',
    'Understanding the Grocery Business': 'किराना व्यवसाय को समझना',
    'Family Grocery and Provision Store Business.': 'पारिवारिक किराना एवं राशन स्टोर व्यवसाय।',
    'An important phase of experience in grocery retail, customer relationships, product selection and everyday household requirements.': 'किराना खुदरा, ग्राहक संबंधों, उत्पाद चयन और दैनिक घरेलू आवश्यकताओं के अनुभव का एक महत्वपूर्ण चरण।',
    'Professional and Management Experience': 'व्यावसायिक एवं प्रबंधन अनुभव',
    'Branch Manager – Private Financial Services, Hyderabad.': 'शाखा प्रबंधक – निजी वित्तीय सेवाएँ, हैदराबाद।',
    'A period of professional growth involving branch operations, financial services, management and customer relationships.': 'शाखा संचालन, वित्तीय सेवाओं, प्रबंधन और ग्राहक संबंधों से जुड़ी व्यावसायिक वृद्धि का काल।',
    'Exploring Traditional Wellness': 'पारंपरिक स्वास्थ्य की खोज',
    'Training in Indigenous Cow-Based Health Products.': 'देशी गोवंश आधारित स्वास्थ्य उत्पादों में प्रशिक्षण।',
    'An important step towards understanding traditional indigenous cow-based products and their place in traditional lifestyles.': 'पारंपरिक देशी गोवंश आधारित उत्पादों और पारंपरिक जीवनशैली में उनके स्थान को समझने की दिशा में एक महत्वपूर्ण कदम।',
    'Learning Natural Farming Practices': 'प्राकृतिक खेती पद्धतियाँ सीखना',
    'Training in Subhash Palekar Natural Farming and Panchagavya Practices.': 'सुभाष पालेकर प्राकृतिक खेती और पंचगव्य पद्धतियों में प्रशिक्षण।',
    'An opportunity to explore traditional agricultural knowledge, natural farming methods and sustainable practices.': 'पारंपरिक कृषि ज्ञान, प्राकृतिक खेती विधियों और टिकाऊ पद्धतियों को जानने का अवसर।',
    'Spreading Awareness': 'जागरूकता फैलाना',
    'Approximately 100 Health and Food Awareness Camps.': 'लगभग 100 स्वास्थ्य एवं खाद्य जागरूकता शिविर।',
    'Participation in health and food awareness initiatives aimed at encouraging traditional food habits, natural living and greater awareness among communities.': 'पारंपरिक खान-पान की आदतों, प्राकृतिक जीवन और समुदायों में अधिक जागरूकता को प्रोत्साहित करने वाली स्वास्थ्य एवं खाद्य जागरूकता पहलों में भागीदारी।',
    'Entrepreneurial Journey': 'उद्यमशील यात्रा',
    'Establishment of Swadeshi Natural Products': 'स्वदेशी नेचुरल प्रोडक्ट्स की स्थापना',
    'The development of Swadeshi Natural Products marked an important step in transforming years of experience, learning and interest in traditional food practices into an entrepreneurial initiative.': 'स्वदेशी नेचुरल प्रोडक्ट्स का विकास वर्षों के अनुभव, सीख और पारंपरिक खाद्य पद्धतियों में रुचि को एक उद्यमशील पहल में बदलने की दिशा में एक महत्वपूर्ण कदम था।',
    'The objective was to bring wholesome groceries and natural products closer to households while encouraging responsible sourcing and supporting traditional producers.': 'उद्देश्य था पौष्टिक किराना और प्राकृतिक उत्पादों को घरों के और करीब लाना, साथ ही जिम्मेदार सोर्सिंग को प्रोत्साहित करना और पारंपरिक उत्पादकों का समर्थन करना।',
    'Continuing the Journey': 'यात्रा जारी है',
    'A phase of continued business development, recognitions, media appearances and community initiatives.': 'निरंतर व्यावसायिक विकास, सम्मान, मीडिया उपस्थिति और सामुदायिक पहलों का एक चरण।',
    'Our Contributions': 'हमारा योगदान',
    'Creating Awareness, Inspiring Change': 'जागरूकता पैदा करना, बदलाव के लिए प्रेरित करना',
    'We believe that awareness and education are important steps towards encouraging healthier lifestyles and responsible food choices. Our journey has included initiatives such as:': 'हम मानते हैं कि जागरूकता और शिक्षा स्वस्थ जीवनशैली और जिम्मेदार खाद्य विकल्पों को प्रोत्साहित करने की दिशा में महत्वपूर्ण कदम हैं। हमारी यात्रा में इस प्रकार की पहलें शामिल रही हैं:',
    'Health & Food Awareness': 'स्वास्थ्य एवं खाद्य जागरूकता',
    'Approximately 100 health and food awareness camps during 2017–2018.': '2017–2018 के दौरान लगभग 100 स्वास्थ्य एवं खाद्य जागरूकता शिविर।',
    'Natural Farming Awareness': 'प्राकृतिक खेती जागरूकता',
    'Encouraging awareness of natural farming practices and traditional agricultural knowledge.': 'प्राकृतिक खेती पद्धतियों और पारंपरिक कृषि ज्ञान के प्रति जागरूकता को प्रोत्साहित करना।',
    'Traditional Food Practices': 'पारंपरिक खाद्य पद्धतियाँ',
    'Promoting awareness of traditional Indian food habits and indigenous food varieties.': 'पारंपरिक भारतीय खान-पान की आदतों और देशी खाद्य किस्मों के प्रति जागरूकता को बढ़ावा देना।',
    'Natural Living': 'प्राकृतिक जीवन',
    'Encouraging people to reconnect with nature and understand the importance of conscious food choices.': 'लोगों को प्रकृति से फिर जुड़ने और सजग खाद्य विकल्पों के महत्व को समझने के लिए प्रोत्साहित करना।',
    'Recognition & Appreciation': 'सम्मान एवं प्रशंसा',
    'Every Recognition Inspires Us to Move Forward': 'प्रत्येक सम्मान हमें आगे बढ़ने के लिए प्रेरित करता है',
    'Our journey continues to be shaped by learning, community participation, business development and recognition. This section celebrates the recognitions and milestones associated with Swadeshi Natural Products and its founder.': 'हमारी यात्रा सीख, सामुदायिक भागीदारी, व्यावसायिक विकास और सम्मान से आकार लेती रहती है। यह अनुभाग स्वदेशी नेचुरल प्रोडक्ट्स और इसके संस्थापक से जुड़े सम्मानों और पड़ावों का उत्सव है।',
    'Business Awards and Recognitions': 'व्यावसायिक पुरस्कार एवं सम्मान',
    'Membership Certificates': 'सदस्यता प्रमाणपत्र',
    'Industry and Association Memberships': 'उद्योग एवं संघ सदस्यताएँ',
    'Media Appearances': 'मीडिया में उपस्थिति',
    'Newspaper and Magazine Features': 'समाचार पत्र एवं पत्रिका फीचर',
    'Community Recognition': 'सामुदायिक सम्मान',
    'Individual awards, certificates, publications and recognition details will be displayed with their respective supporting documents.': 'व्यक्तिगत पुरस्कार, प्रमाणपत्र, प्रकाशन और सम्मान विवरण उनके संबंधित सहायक दस्तावेज़ों के साथ प्रदर्शित किए जाएँगे।',
    'Our Inspirations': 'हमारी प्रेरणाएँ',
    'Guided by Traditional Wisdom and Timeless Values': 'पारंपरिक ज्ञान और कालजयी मूल्यों से निर्देशित',
    'Shri Rajiv Dixit': 'श्री राजीव दीक्षित',
    'Padma Shri Subhash Palekar': 'पद्म श्री सुभाष पालेकर',
    'Yoga Guru Sri Rishi Prabhakar': 'योग गुरु श्री ऋषि प्रभाकर',
    'Our philosophy is influenced by individuals and movements that have encouraged traditional Indian living, sustainable agriculture and holistic development.': 'हमारा दर्शन उन व्यक्तियों और आंदोलनों से प्रभावित है जिन्होंने पारंपरिक भारतीय जीवन, टिकाऊ कृषि और समग्र विकास को प्रोत्साहित किया है।',
    'Inspired by the Swadeshi movement, traditional Indian living and the importance of indigenous knowledge.': 'स्वदेशी आंदोलन, पारंपरिक भारतीय जीवन और देशी ज्ञान के महत्व से प्रेरित।',
    'Inspired by natural farming practices, sustainable agriculture and traditional agricultural wisdom.': 'प्राकृतिक खेती पद्धतियों, टिकाऊ कृषि और पारंपरिक कृषि ज्ञान से प्रेरित।',
    'Inspired by holistic living, personal development and a balanced approach towards life.': 'समग्र जीवन, व्यक्तिगत विकास और जीवन के प्रति संतुलित दृष्टिकोण से प्रेरित।',
    'These inspirations continue to strengthen our interest in traditional knowledge, natural living and responsible practices.': 'ये प्रेरणाएँ पारंपरिक ज्ञान, प्राकृतिक जीवन और जिम्मेदार पद्धतियों में हमारी रुचि को मजबूत बनाए रखती हैं।',
    'Looking Ahead': 'आगे की ओर',
    'Every milestone in our journey represents an opportunity to learn, improve and move forward.': 'हमारी यात्रा का प्रत्येक पड़ाव सीखने, सुधारने और आगे बढ़ने का अवसर है।',
    'As Swadeshi Natural Products continues to develop, we remain focused on our commitment to customers, farmers, traditional producers and the larger natural food community.': 'जैसे-जैसे स्वदेशी नेचुरल प्रोडक्ट्स आगे बढ़ रहा है, हम ग्राहकों, किसानों, पारंपरिक उत्पादकों और व्यापक प्राकृतिक खाद्य समुदाय के प्रति अपनी प्रतिबद्धता पर केंद्रित बने हुए हैं।',
    'Our journey continues, guided by tradition and inspired by nature.': 'हमारी यात्रा जारी है, परंपरा से निर्देशित और प्रकृति से प्रेरित।',
    'Be a Part of Our Journey': 'हमारी यात्रा का हिस्सा बनें',
    'Explore our products, learn about our philosophy and join us in our commitment towards natural living.': 'हमारे उत्पादों को देखें, हमारे दर्शन के बारे में जानें और प्राकृतिक जीवन के प्रति हमारी प्रतिबद्धता में शामिल हों।',

    /* ── Goals page ───────────────────────────────────────────────── */
    'Building a Healthier Future Through Nature, Tradition and Innovation.': 'प्रकृति, परंपरा और नवाचार के माध्यम से एक स्वस्थ भविष्य का निर्माण।',
    'At Swadeshi Natural Products, we believe that the future of healthy living begins with reconnecting to our traditional food practices and making wholesome products accessible to every household.': 'स्वदेशी नेचुरल प्रोडक्ट्स में हम मानते हैं कि स्वस्थ जीवन का भविष्य हमारी पारंपरिक खाद्य पद्धतियों से फिर जुड़ने और पौष्टिक उत्पादों को हर घर तक सुलभ बनाने से शुरू होता है।',
    "Our goals are driven by a larger purpose: to encourage responsible food choices, support natural farmers, preserve India's agricultural heritage and build a trusted national brand in natural food and traditional lifestyle products.": 'हमारे लक्ष्य एक बड़े उद्देश्य से प्रेरित हैं: जिम्मेदार खाद्य विकल्पों को प्रोत्साहित करना, प्राकृतिक किसानों का समर्थन करना, भारत की कृषि विरासत को संरक्षित करना और प्राकृतिक खाद्य एवं पारंपरिक जीवनशैली उत्पादों में एक विश्वसनीय राष्ट्रीय ब्रांड बनाना।',
    'We see our growth not just as a business opportunity, but as an opportunity to create meaningful connections between farmers, producers and consumers.': 'हम अपनी वृद्धि को केवल एक व्यावसायिक अवसर नहीं, बल्कि किसानों, उत्पादकों और उपभोक्ताओं के बीच सार्थक संबंध बनाने का अवसर मानते हैं।',
    'Our Vision': 'हमारी दृष्टि',
    'A Healthier India, Rooted in Tradition.': 'एक स्वस्थ भारत, परंपरा में निहित।',
    'To establish Swadeshi Natural Products as a trusted national brand in natural food and traditional lifestyle products, making wholesome groceries accessible to families across India while supporting farmers and protecting nature.': 'स्वदेशी नेचुरल प्रोडक्ट्स को प्राकृतिक खाद्य और पारंपरिक जीवनशैली उत्पादों में एक विश्वसनीय राष्ट्रीय ब्रांड के रूप में स्थापित करना, किसानों का समर्थन करते और प्रकृति की रक्षा करते हुए पूरे भारत के परिवारों के लिए पौष्टिक किराना सुलभ बनाना।',
    'We envision a future where traditional food knowledge, responsible sourcing and natural agricultural practices become an integral part of everyday household choices.': 'हम एक ऐसे भविष्य की कल्पना करते हैं जहाँ पारंपरिक खाद्य ज्ञान, जिम्मेदार सोर्सिंग और प्राकृतिक कृषि पद्धतियाँ प्रत्येक घर के दैनिक विकल्पों का अभिन्न अंग बन जाएँ।',
    'Our Mission': 'हमारा मिशन',
    'What We Aim to Achieve': 'हम क्या हासिल करना चाहते हैं',
    'Healthy Food for Every Household': 'हर घर के लिए स्वस्थ भोजन',
    'Bring traditionally processed and responsibly sourced food products to every household, making wholesome grocery choices more accessible to families.': 'पारंपरिक रूप से प्रसंस्कृत और जिम्मेदारी से प्राप्त खाद्य उत्पाद हर घर तक पहुँचाना, जिससे परिवारों के लिए पौष्टिक किराना विकल्प अधिक सुलभ हों।',
    'Supporting Natural Farmers': 'प्राकृतिक किसानों का समर्थन',
    'Build stronger connections with natural farmers and rural producers while encouraging responsible agricultural practices and supporting rural entrepreneurship.': 'प्राकृतिक किसानों और ग्रामीण उत्पादकों के साथ मजबूत संबंध बनाना, साथ ही जिम्मेदार कृषि पद्धतियों को प्रोत्साहित करना और ग्रामीण उद्यमशीलता का समर्थन करना।',
    'Preserving Indian Agricultural Heritage': 'भारतीय कृषि विरासत का संरक्षण',
    "Promote awareness and preserve indigenous rice, millet and seed varieties that represent India's rich agricultural and food heritage.": 'भारत की समृद्ध कृषि और खाद्य विरासत का प्रतिनिधित्व करने वाली देशी चावल, बाजरा और बीज किस्मों के प्रति जागरूकता बढ़ाना और उन्हें संरक्षित करना।',
    'Encouraging Sustainable Agriculture': 'टिकाऊ कृषि को प्रोत्साहन',
    'Promote indigenous cow protection, traditional agricultural knowledge and environmentally responsible farming practices.': 'देशी गोवंश संरक्षण, पारंपरिक कृषि ज्ञान और पर्यावरण के प्रति जिम्मेदार खेती पद्धतियों को बढ़ावा देना।',
    'Creating Food Awareness': 'खाद्य जागरूकता का निर्माण',
    'Educate families about balanced food habits, traditional food practices and the importance of conscious food choices.': 'परिवारों को संतुलित खान-पान की आदतों, पारंपरिक खाद्य पद्धतियों और सजग खाद्य विकल्पों के महत्व के बारे में शिक्षित करना।',
    'Building a Nationwide Network': 'देशव्यापी नेटवर्क का निर्माण',
    'Develop a strong nationwide presence through Swadeshi retail stores, franchise opportunities, wholesale networks and distribution partnerships.': 'स्वदेशी खुदरा स्टोर, फ्रैंचाइज़ी अवसरों, होलसेल नेटवर्क और वितरण साझेदारियों के माध्यम से एक मजबूत देशव्यापी उपस्थिति विकसित करना।',
    'Our Business Goals': 'हमारे व्यावसायिक लक्ष्य',
    'Growing with Purpose. Expanding with Responsibility.': 'उद्देश्य के साथ विकास। जिम्मेदारी के साथ विस्तार।',
    'Our long-term business ambitions are focused on building a sustainable and trusted brand with a strong presence across India.': 'हमारी दीर्घकालिक व्यावसायिक महत्वाकांक्षाएँ पूरे भारत में एक मजबूत उपस्थिति के साथ एक टिकाऊ और विश्वसनीय ब्रांड बनाने पर केंद्रित हैं।',
    '₹100 CRORE': '₹100 करोड़',
    'Our stated future annual sales ambition reflects our aspiration to develop Swadeshi Natural Products into a significant national brand in the natural food and traditional grocery sector.': 'हमारी घोषित भविष्य की वार्षिक बिक्री महत्वाकांक्षा प्राकृतिक खाद्य और पारंपरिक किराना क्षेत्र में स्वदेशी नेचुरल प्रोडक्ट्स को एक महत्वपूर्ण राष्ट्रीय ब्रांड के रूप में विकसित करने की हमारी आकांक्षा को दर्शाती है।',
    'To work towards this ambition, we are focused on four major growth pillars.': 'इस महत्वाकांक्षा की दिशा में कार्य करने के लिए, हम चार प्रमुख विकास स्तंभों पर केंद्रित हैं।',
    '1. Retail Expansion': '1. खुदरा विस्तार',
    'Build a wider retail presence through Swadeshi Natural Products stores and make our products accessible to more households.': 'स्वदेशी नेचुरल प्रोडक्ट्स स्टोर के माध्यम से व्यापक खुदरा उपस्थिति बनाना और हमारे उत्पादों को अधिक घरों तक सुलभ बनाना।',
    '2. Franchise Network': '2. फ्रैंचाइज़ी नेटवर्क',
    'Develop franchise opportunities for entrepreneurs who share our interest in traditional food, natural products and responsible business practices.': 'उन उद्यमियों के लिए फ्रैंचाइज़ी अवसर विकसित करना जो पारंपरिक भोजन, प्राकृतिक उत्पादों और जिम्मेदार व्यावसायिक पद्धतियों में हमारी रुचि साझा करते हैं।',
    '3. Wholesale & Distribution': '3. होलसेल और वितरण',
    'Strengthen our wholesale and distribution network to connect with retailers, business partners and customers across different markets.': 'विभिन्न बाजारों में खुदरा विक्रेताओं, व्यावसायिक भागीदारों और ग्राहकों से जुड़ने के लिए हमारे होलसेल और वितरण नेटवर्क को मजबूत करना।',
    '4. Nationwide Presence': '4. देशव्यापी उपस्थिति',
    'Expand our reach across India through online retail, distribution partnerships and a growing network of physical stores.': 'ऑनलाइन खुदरा, वितरण साझेदारियों और भौतिक स्टोर के बढ़ते नेटवर्क के माध्यम से पूरे भारत में अपनी पहुँच का विस्तार करना।',
    'Our Commitment to Farmers': 'किसानों के प्रति हमारी प्रतिबद्धता',
    "We believe that farmers and rural producers are important contributors to India's food ecosystem.": 'हम मानते हैं कि किसान और ग्रामीण उत्पादक भारत के खाद्य तंत्र में महत्वपूर्ण योगदानकर्ता हैं।',
    'Our commitment is to encourage stronger connections between natural farmers, traditional producers and consumers.': 'हमारी प्रतिबद्धता प्राकृतिक किसानों, पारंपरिक उत्पादकों और उपभोक्ताओं के बीच मजबूत संबंधों को प्रोत्साहित करना है।',
    'We aspire to support rural entrepreneurship, promote awareness of natural farming and contribute towards preserving traditional agricultural knowledge.': 'हम ग्रामीण उद्यमशीलता का समर्थन करने, प्राकृतिक खेती के प्रति जागरूकता बढ़ाने और पारंपरिक कृषि ज्ञान को संरक्षित करने में योगदान देने की आकांक्षा रखते हैं।',
    'Our Commitment to Customers': 'ग्राहकों के प्रति हमारी प्रतिबद्धता',
    'Customer trust is at the heart of our growth. We aim to provide a dependable shopping experience through:': 'ग्राहक विश्वास हमारी वृद्धि का केंद्र है। हम इनके माध्यम से एक भरोसेमंद खरीदारी अनुभव प्रदान करना चाहते हैं:',
    'Carefully selected product offerings.': 'सावधानीपूर्वक चयनित उत्पाद प्रस्ताव।',
    'Responsible sourcing practices.': 'जिम्मेदार सोर्सिंग पद्धतियाँ।',
    'Transparent product information.': 'पारदर्शी उत्पाद जानकारी।',
    'Convenient online shopping.': 'सुविधाजनक ऑनलाइन खरीदारी।',
    'Reliable customer support.': 'विश्वसनीय ग्राहक सहायता।',
    'Long-term customer relationships.': 'दीर्घकालिक ग्राहक संबंध।',
    'Our objective is to become a trusted grocery destination for families looking for natural and traditional food products.': 'हमारा उद्देश्य प्राकृतिक और पारंपरिक खाद्य उत्पादों की तलाश करने वाले परिवारों के लिए एक विश्वसनीय किराना गंतव्य बनना है।',
    'Our Commitment to the Future': 'भविष्य के प्रति हमारी प्रतिबद्धता',
    'Growing Together, Naturally.': 'साथ मिलकर, स्वाभाविक रूप से विकास।',
    'At Swadeshi Natural Products, we believe that healthier families begin with better food choices.': 'स्वदेशी नेचुरल प्रोडक्ट्स में हम मानते हैं कि स्वस्थ परिवार बेहतर खाद्य विकल्पों से शुरू होते हैं।',
    'Our journey is driven by a commitment to traditional food wisdom, responsible sourcing, farmer empowerment and sustainable living.': 'हमारी यात्रा पारंपरिक खाद्य ज्ञान, जिम्मेदार सोर्सिंग, किसान सशक्तिकरण और टिकाऊ जीवन के प्रति प्रतिबद्धता से संचालित है।',
    'As we grow, our focus remains on building lasting relationships with customers, supporting rural producers and making natural products accessible to households across India.': 'जैसे-जैसे हम बढ़ते हैं, हमारा ध्यान ग्राहकों के साथ स्थायी संबंध बनाने, ग्रामीण उत्पादकों का समर्थन करने और पूरे भारत के घरों तक प्राकृतिक उत्पाद सुलभ बनाने पर केंद्रित रहता है।',
    'We aspire to build an organisation that combines traditional Indian values with modern business practices, creating opportunities for farmers, entrepreneurs, partners and consumers.': 'हम एक ऐसा संगठन बनाने की आकांक्षा रखते हैं जो पारंपरिक भारतीय मूल्यों को आधुनिक व्यावसायिक पद्धतियों के साथ जोड़ता है और किसानों, उद्यमियों, भागीदारों और उपभोक्ताओं के लिए अवसर पैदा करता है।',
    'Join Us in Building a Better Tomorrow': 'बेहतर कल के निर्माण में हमसे जुड़ें',
    'Whether you are a customer, farmer, retailer, distributor or aspiring business partner, there is an opportunity to be part of our journey. Together, we can work towards a future that values nature, respects tradition and encourages healthier living.': 'चाहे आप ग्राहक हों, किसान हों, खुदरा विक्रेता हों, वितरक हों या इच्छुक व्यावसायिक भागीदार हों, हमारी यात्रा का हिस्सा बनने का अवसर है। साथ मिलकर, हम ऐसे भविष्य की दिशा में कार्य कर सकते हैं जो प्रकृति को महत्व देता है, परंपरा का सम्मान करता है और स्वस्थ जीवन को प्रोत्साहित करता है।',

    /* ── Events page ──────────────────────────────────────────────── */
    'Back to Store': 'स्टोर पर वापस जाएँ',
    'Our Events': 'हमारे कार्यक्रम',
    'Wellness Events & Experiences': 'स्वास्थ्य कार्यक्रम एवं अनुभव',
    'Join us for inspiring sessions, workshops and community events to learn, heal and live a more natural life.': 'प्रेरणादायक सत्रों, कार्यशालाओं और सामुदायिक कार्यक्रमों में हमसे जुड़ें — सीखें, स्वस्थ हों और अधिक प्राकृतिक जीवन जिएँ।',
    'All Events': 'सभी कार्यक्रम',
    'Workshops': 'कार्यशालाएँ',
    'Yoga & Wellness': 'योग और सेहत',
    'Community': 'समुदाय',
    'Upcoming Events': 'आगामी कार्यक्रम',
    'Past Events': 'पिछले कार्यक्रम',
    'Event': 'कार्यक्रम',
    'Past': 'पिछला',
    'Event concluded': 'कार्यक्रम संपन्न',
    'Photos & Videos →': 'फ़ोटो और वीडियो →',
    'Register Now →': 'अभी पंजीकरण करें →',
    'Register Now': 'अभी पंजीकरण करें',
    'Registering…': 'पंजीकरण हो रहा है…',
    'Registered ✓': 'पंजीकृत ✓',
    'Register for this Event': 'इस कार्यक्रम के लिए पंजीकरण करें',
    'Full name': 'पूरा नाम',
    'Your full name': 'आपका पूरा नाम',
    'Email': 'ईमेल',
    'Phone number': 'फ़ोन नंबर',
    '10-digit mobile number': '10 अंकों का मोबाइल नंबर',
    'Gender': 'लिंग',
    'Select gender': 'लिंग चुनें',
    'Male': 'पुरुष',
    'Female': 'महिला',
    'Other': 'अन्य',
    'Expert Guidance': 'विशेषज्ञ मार्गदर्शन',
    'Learn from wellness experts': 'स्वास्थ्य विशेषज्ञों से सीखें',
    'Community Connect': 'समुदाय से जुड़ाव',
    'Meet like-minded people': 'समान विचारधारा वाले लोगों से मिलें',
    'Hands-on Experience': 'प्रत्यक्ष अनुभव',
    'Practical, real-world learning': 'व्यावहारिक, वास्तविक दुनिया की सीख',
    'A Healthier You': 'एक स्वस्थ आप',
    'Take home lasting value': 'स्थायी मूल्य साथ ले जाएँ',
    'No upcoming events right now': 'अभी कोई आगामी कार्यक्रम नहीं है',
    'New events will appear here as soon as they are announced.': 'घोषणा होते ही नए कार्यक्रम यहाँ दिखाई देंगे।',
    'No events in this category': 'इस श्रेणी में कोई कार्यक्रम नहीं है',
    'Try a different filter to see more events.': 'अधिक कार्यक्रम देखने के लिए कोई अन्य फ़िल्टर आज़माएँ।',
    'Please enter your full name.': 'कृपया अपना पूरा नाम दर्ज करें।',
    'Please enter a valid email address.': 'कृपया एक मान्य ईमेल पता दर्ज करें।',
    'Please enter a valid phone number.': 'कृपया एक मान्य फ़ोन नंबर दर्ज करें।',
    'Please select a gender.': 'कृपया लिंग चुनें।',
    'Could not complete registration.': 'पंजीकरण पूरा नहीं हो सका।',
    'Something went wrong. Please try again.': 'कुछ गलत हो गया। कृपया पुनः प्रयास करें।'
  };

  /* ------------------------------------------------------------------ *
   *  English → Telugu dictionary. Keys are the exact English strings     *
   *  (whitespace is normalised before lookup).                           *
   * ------------------------------------------------------------------ */
  var TE = {
    /* ── Announcement bar ─────────────────────────────────────────── */
    'Free delivery on orders above ₹499 | Use code NATURAL10 for 10% off your first order': '₹499 పైన ఆర్డర్లపై ఉచిత డెలివరీ | మీ మొదటి ఆర్డర్‌పై 10% తగ్గింపు కోసం NATURAL10 కోడ్‌ను ఉపయోగించండి',

    /* ── Header / navigation / footer ─────────────────────────────── */
    'Home': 'హోమ్',
    'About Us': 'మా గురించి',
    'Achievements': 'విజయాలు',
    'Our Goals': 'మా లక్ష్యాలు',
    'Contact Us': 'మమ్మల్ని సంప్రదించండి',
    'Shop Now': 'ఇప్పుడే కొనండి',
    'Menu': 'మెనూ',
    'Categories': 'వర్గాలు',
    'Quick Links': 'త్వరిత లింకులు',
    'Home Care': 'హోమ్ కేర్',
    'Cosmetics': 'కాస్మెటిక్స్',
    'Ready to Eat': 'తినడానికి సిద్ధం',
    'Medicine': 'ఔషధం',
    'Pickle & Jam': 'పచ్చడి & జామ్',
    'Privacy Policy': 'గోప్యతా విధానం',
    'Click here for location': 'స్థానం కోసం ఇక్కడ క్లిక్ చేయండి',
    'WhatsApp': 'వాట్సాప్',
    '© 2024 Swadeshi Natural Products. All rights reserved.': '© 2024 స్వదేశీ నేచురల్ ప్రొడక్ట్స్. సర్వ హక్కులు కలవు.',
    'Made with 🌿 in India': 'భారతదేశంలో 🌿తో తయారు చేయబడింది',
    "Bringing nature's best to your doorstep. Organic, honest, and made with love for your family's health.": 'ప్రకృతి యొక్క ఉత్తమమైనది మీ ఇంటి వద్దకు. మీ కుటుంబ ఆరోగ్యం కోసం సేంద్రీయ, నిజాయితీగా మరియు ప్రేమతో తయారు చేయబడింది.',
    'Rooted in Tradition. Inspired by Nature. Committed to Health.': 'సంప్రదాయంలో పాతుకుపోయింది. ప్రకృతి నుండి ప్రేరణ. ఆరోగ్యానికి కట్టుబడి.',

    /* ── About page ───────────────────────────────────────────────── */
    'About Swadeshi Natural Products': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్ గురించి',
    'Complete Healthy Grocery Store for the Whole Family': 'మొత్తం కుటుంబానికి పూర్తి ఆరోగ్యకరమైన కిరాణా స్టోర్',
    'Who We Are': 'మేము ఎవరు',
    'SWADESHI NATURAL PRODUCTS is a Hyderabad-based natural food and traditional lifestyle enterprise committed to bringing wholesome, traditionally processed and responsibly sourced food products to every household.': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్ హైదరాబాద్‌లో ఉన్న సహజ ఆహార మరియు సాంప్రదాయ జీవనశైలి సంస్థ, ప్రతి ఇంటికి పోషకమైన, సాంప్రదాయికంగా ప్రాసెస్ చేసిన మరియు బాధ్యతాయుతంగా సేకరించిన ఆహార ఉత్పత్తులను అందించడానికి కట్టుబడి ఉంది.',
    "Built on the philosophy of reconnecting people with India's ancient food wisdom, we believe in preserving traditional food practices, encouraging natural farming and making quality natural products accessible to modern families.": 'ప్రజలను భారతదేశపు ప్రాచీన ఆహార జ్ఞానంతో తిరిగి కలపడం అనే తత్వంపై నిర్మించబడిన మేము, సాంప్రదాయ ఆహార పద్ధతులను కాపాడటం, సహజ వ్యవసాయాన్ని ప్రోత్సహించడం మరియు నాణ్యమైన సహజ ఉత్పత్తులను ఆధునిక కుటుంబాలకు అందుబాటులో ఉంచడం నమ్ముతాము.',
    'Our journey is inspired by the belief that good health begins with good food. We aim to bridge the gap between farmers who practise natural farming and consumers who seek better-quality food for their families.': 'మంచి ఆరోగ్యం మంచి ఆహారంతో మొదలవుతుందనే నమ్మకంతో మా ప్రయాణం ప్రేరణ పొందింది. సహజ వ్యవసాయం చేసే రైతులు మరియు తమ కుటుంబాల కోసం మెరుగైన నాణ్యత గల ఆహారాన్ని కోరే వినియోగదారుల మధ్య దూరాన్ని తగ్గించడం మా లక్ష్యం.',
    'From traditional rice varieties and wholesome grains to cold-pressed oils, pulses, dry fruits and natural lifestyle products, we bring together a range of products that reflect our commitment to traditional food culture and responsible sourcing.': 'సాంప్రదాయ బియ్యం రకాలు మరియు పోషకమైన ధాన్యాల నుండి కోల్డ్-ప్రెస్డ్ నూనెలు, పప్పులు, ఎండు పండ్లు మరియు సహజ జీవనశైలి ఉత్పత్తుల వరకు, సాంప్రదాయ ఆహార సంస్కృతి మరియు బాధ్యతాయుత సోర్సింగ్ పట్ల మా నిబద్ధతను ప్రతిబింబించే ఉత్పత్తుల శ్రేణిని మేము ఒకచోట చేరుస్తాము.',
    'At Swadeshi Natural Products, we are not just building a grocery business; we are working towards a lifestyle that values nature, tradition, quality and conscious living.': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్‌లో మేము కేవలం కిరాణా వ్యాపారాన్ని నిర్మించడం లేదు; ప్రకృతి, సంప్రదాయం, నాణ్యత మరియు సజాగ్రత జీవనాన్ని గౌరవించే జీవనశైలి వైపు పని చేస్తున్నాము.',
    'Meet Our Founder': 'మా స్థాపకుడిని కలవండి',
    'Founder – Swadeshi Natural Products': 'స్థాపకుడు – స్వదేశీ నేచురల్ ప్రొడక్ట్స్',
    'Bhandary Raju Shetty': 'భండారి రాజు శెట్టి',
    'Coming from a rural background near Mantralayam, Raju Shetty developed a deep appreciation for agriculture, traditional Indian food practices and nature.': 'మంత్రాలయం సమీపంలోని గ్రామీణ నేపథ్యం నుండి వచ్చిన రాజు శెట్టి వ్యవసాయం, సాంప్రదాయ భారతీయ ఆహార పద్ధతులు మరియు ప్రకృతి పట్ల లోతైన అవగాహన పెంచుకున్నారు.',
    'His professional journey across accounting, retail management, financial services, natural farming awareness and traditional wellness gradually shaped his understanding of traditional food systems and natural living.': 'అకౌంటింగ్, రిటైల్ నిర్వహణ, ఆర్థిక సేవలు, సహజ వ్యవసాయ అవగాహన మరియు సాంప్రదాయ ఆరోగ్య రంగాల్లోని ఆయన వృత్తిపరమైన ప్రయాణం క్రమంగా సాంప్రదాయ ఆహార వ్యవస్థలు మరియు సహజ జీవనం పట్ల ఆయన అవగాహనను రూపొందించింది.',
    'His exposure to indigenous cow-based practices, Subhash Palekar Natural Farming and Panchagavya further strengthened his interest in promoting traditional agricultural knowledge and healthier lifestyles.': 'దేశీ ఆవు ఆధారిత పద్ధతులు, సుభాష్ పాలేకర్ సహజ వ్యవసాయం మరియు పంచగవ్య పట్ల ఆయనకున్న పరిచయం, సాంప్రదాయ వ్యవసాయ జ్ఞానం మరియు ఆరోగ్యకరమైన జీవనశైలిని ప్రోత్సహించడంలో ఆయన ఆసక్తిని మరింత బలపరిచింది.',
    "Driven by his belief in India's traditional wisdom and the importance of responsible food choices, he established Swadeshi Natural Products with an objective to connect natural farmers and consumers while encouraging sustainable living.": 'భారతదేశ సాంప్రదాయ జ్ఞానం మరియు బాధ్యతాయుత ఆహార ఎంపికల ప్రాముఖ్యతపై ఆయన నమ్మకంతో నడిచి, సహజ రైతులు మరియు వినియోగదారులను కలపడం మరియు సుస్థిర జీవనాన్ని ప్రోత్సహించడం లక్ష్యంగా ఆయన స్వదేశీ నేచురల్ ప్రొడక్ట్స్‌ను స్థాపించారు.',
    "His vision continues to guide the company's journey towards making wholesome groceries and natural products accessible to families.": 'పోషకమైన కిరాణా మరియు సహజ ఉత్పత్తులను కుటుంబాలకు అందుబాటులో ఉంచే దిశగా కంపెనీ ప్రయాణానికి ఆయన దృష్టి మార్గనిర్దేశం చేస్తూనే ఉంది.',
    'Our Philosophy': 'మా తత్వం',
    'What We Believe In': 'మేము ఏమి నమ్ముతాము',
    'Purity & Quality': 'స్వచ్ఛత & నాణ్యత',
    'We believe that quality begins with responsible sourcing, careful selection and a commitment to product integrity.': 'నాణ్యత బాధ్యతాయుత సోర్సింగ్, జాగ్రత్తగా ఎంపిక మరియు ఉత్పత్తి సమగ్రత పట్ల నిబద్ధతతో మొదలవుతుందని మేము నమ్ముతాము.',
    'Nature First': 'ప్రకృతి మొదట',
    'We encourage environmentally responsible agricultural practices and a closer connection with nature.': 'మేము పర్యావరణ పరంగా బాధ్యతాయుత వ్యవసాయ పద్ధతులను మరియు ప్రకృతితో మరింత సన్నిహిత సంబంధాన్ని ప్రోత్సహిస్తాము.',
    'Farmer Empowerment': 'రైతు సాధికారత',
    'We believe in supporting natural farmers, rural producers and traditional agricultural communities.': 'సహజ రైతులు, గ్రామీణ ఉత్పత్తిదారులు మరియు సాంప్రదాయ వ్యవసాయ సమాజాలకు మద్దతు ఇవ్వడంలో మేము నమ్ముతాము.',
    'Customer Trust': 'వినియోగదారు విశ్వాసం',
    'We value transparency, customer satisfaction, education and long-term relationships with every household we serve.': 'మేము పారదర్శకత, వినియోగదారు సంతృప్తి, అవగాహన మరియు మేము సేవించే ప్రతి ఇంటితో దీర్ఘకాలిక సంబంధాలను విలువైనవిగా భావిస్తాము.',
    'Indian Heritage': 'భారతీయ వారసత్వం',
    "We believe in preserving India's traditional food knowledge, indigenous agricultural practices and cultural heritage.": 'భారతదేశ సాంప్రదాయ ఆహార జ్ఞానం, దేశీయ వ్యవసాయ పద్ధతులు మరియు సాంస్కృతిక వారసత్వాన్ని కాపాడటంలో మేము నమ్ముతాము.',
    'Social Responsibility': 'సామాజిక బాధ్యత',
    'We aspire to contribute towards healthier communities through awareness, education and responsible business practices.': 'అవగాహన, విద్య మరియు బాధ్యతాయుత వ్యాపార పద్ధతుల ద్వారా ఆరోగ్యకరమైన సమాజాలకు తోడ్పడాలని మేము ఆశిస్తున్నాము.',
    'Company at a Glance': 'ఒక్క చూపులో కంపెనీ',
    'Business Name': 'వ్యాపార పేరు',
    'Founder': 'స్థాపకుడు',
    'Location': 'ప్రాంతం',
    'Kukatpally, Hyderabad, Telangana': 'కూకట్‌పల్లి, హైదరాబాద్, తెలంగాణ',
    'Industry': 'పరిశ్రమ',
    'Natural Foods, Groceries & Traditional Wellness': 'సహజ ఆహారాలు, కిరాణా & సాంప్రదాయ ఆరోగ్యం',
    'Business Model': 'వ్యాపార నమూనా',
    'Retail, Online, Wholesale & Distribution': 'రిటైల్, ఆన్‌లైన్, హోల్‌సేల్ & పంపిణీ',
    'Previously Reported Annual Turnover': 'గతంలో నివేదించిన వార్షిక టర్నోవర్',
    '₹3.5 Crore': '₹3.5 కోట్లు',
    'Future Annual Sales Target': 'భవిష్యత్ వార్షిక అమ్మకాల లక్ష్యం',
    '₹100 Crore': '₹100 కోట్లు',
    'Contact Numbers': 'సంప్రదింపు నంబర్లు',
    'Our Promise': 'మా వాగ్దానం',
    'We remain committed to bringing traditional food wisdom closer to modern households.': 'సాంప్రదాయ ఆహార జ్ఞానాన్ని ఆధునిక గృహాలకు మరింత దగ్గరగా తీసుకురావడానికి మేము కట్టుబడి ఉన్నాము.',
    'Every step we take is guided by our belief in nature, responsible sourcing, farmer support and customer trust.': 'మేము వేసే ప్రతి అడుగు ప్రకృతి, బాధ్యతాయుత సోర్సింగ్, రైతు మద్దతు మరియు వినియోగదారు విశ్వాసంపై మా నమ్మకంతో నడుస్తుంది.',
    'Swadeshi Natural Products – Bringing Tradition, Nature and Goodness Together.': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్ – సంప్రదాయం, ప్రకృతి మరియు మంచితనాన్ని కలిపి తీసుకువస్తుంది.',
    'Explore Natural Living': 'సహజ జీవనాన్ని అన్వేషించండి',
    'Discover our collection of natural and traditionally processed products for your family.': 'మీ కుటుంబం కోసం మా సహజ మరియు సాంప్రదాయికంగా ప్రాసెస్ చేసిన ఉత్పత్తుల సేకరణను కనుగొనండి.',

    /* ── Achievements page ────────────────────────────────────────── */
    'Our Journey': 'మా ప్రయాణం',
    'Our Journey & Achievements': 'మా ప్రయాణం & విజయాలు',
    'Every Milestone Tells a Story of Experience, Learning and Commitment.': 'ప్రతి మైలురాయి అనుభవం, నేర్చుకోవడం మరియు నిబద్ధత కథను చెబుతుంది.',
    'The journey of Swadeshi Natural Products is built on years of professional experience, entrepreneurial learning, traditional knowledge and a passion for natural living.': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్ ప్రయాణం సంవత్సరాల వృత్తిపరమైన అనుభవం, వ్యవస్థాపక నేర్చుకోవడం, సాంప్రదాయ జ్ఞానం మరియు సహజ జీవనం పట్ల అభిరుచిపై నిర్మించబడింది.',
    'From early experiences in the grocery and financial sectors to learning about natural farming and traditional agricultural practices, every milestone has contributed to shaping our vision.': 'కిరాణా మరియు ఆర్థిక రంగాల్లోని ప్రారంభ అనుభవాల నుండి సహజ వ్యవసాయం మరియు సాంప్రదాయ వ్యవసాయ పద్ధతులను నేర్చుకోవడం వరకు, ప్రతి మైలురాయి మా దృష్టిని రూపొందించడంలో తోడ్పడింది.',
    'We believe that meaningful growth is not measured only by business success, but also by the knowledge we gain, the communities we reach and the positive contributions we aspire to make.': 'అర్థవంతమైన వృద్ధి కేవలం వ్యాపార విజయంతోనే కాకుండా, మేము పొందే జ్ఞానం, మేము చేరే సమాజాలు మరియు మేము చేయాలనుకునే సానుకూల కృషితో కూడా కొలుస్తారని మేము నమ్ముతాము.',
    'Our Journey Through the Years': 'సంవత్సరాల నుండి మా ప్రయాణం',
    'Building Professional Foundations': 'వృత్తిపరమైన పునాదుల నిర్మాణం',
    'Rice Mill – Accounts and Cash Manager.': 'బియ్యం మిల్లు – అకౌంట్స్ మరియు నగదు నిర్వాహకుడు.',
    'The beginning of a professional journey involving accounting, financial management and exposure to the traditional rice and agricultural business.': 'అకౌంటింగ్, ఆర్థిక నిర్వహణ మరియు సాంప్రదాయ బియ్యం మరియు వ్యవసాయ వ్యాపార పరిచయంతో కూడిన వృత్తిపరమైన ప్రయాణం యొక్క ప్రారంభం.',
    'Understanding the Grocery Business': 'కిరాణా వ్యాపారాన్ని అర్థం చేసుకోవడం',
    'Family Grocery and Provision Store Business.': 'కుటుంబ కిరాణా మరియు నిత్యావసరాల స్టోర్ వ్యాపారం.',
    'An important phase of experience in grocery retail, customer relationships, product selection and everyday household requirements.': 'కిరాణా రిటైల్, వినియోగదారు సంబంధాలు, ఉత్పత్తి ఎంపిక మరియు దైనందిన గృహ అవసరాల్లో అనుభవం యొక్క ముఖ్యమైన దశ.',
    'Professional and Management Experience': 'వృత్తిపరమైన మరియు నిర్వహణ అనుభవం',
    'Branch Manager – Private Financial Services, Hyderabad.': 'శాఖ మేనేజర్ – ప్రైవేట్ ఆర్థిక సేవలు, హైదరాబాద్.',
    'A period of professional growth involving branch operations, financial services, management and customer relationships.': 'శాఖ కార్యకలాపాలు, ఆర్థిక సేవలు, నిర్వహణ మరియు వినియోగదారు సంబంధాలతో కూడిన వృత్తిపరమైన వృద్ధి కాలం.',
    'Exploring Traditional Wellness': 'సాంప్రదాయ ఆరోగ్యాన్ని అన్వేషించడం',
    'Training in Indigenous Cow-Based Health Products.': 'దేశీ ఆవు ఆధారిత ఆరోగ్య ఉత్పత్తులలో శిక్షణ.',
    'An important step towards understanding traditional indigenous cow-based products and their place in traditional lifestyles.': 'సాంప్రదాయ దేశీ ఆవు ఆధారిత ఉత్పత్తులు మరియు సాంప్రదాయ జీవనశైలిలో వాటి స్థానాన్ని అర్థం చేసుకునే దిశగా ఒక ముఖ్యమైన అడుగు.',
    'Learning Natural Farming Practices': 'సహజ వ్యవసాయ పద్ధతులను నేర్చుకోవడం',
    'Training in Subhash Palekar Natural Farming and Panchagavya Practices.': 'సుభాష్ పాలేకర్ సహజ వ్యవసాయం మరియు పంచగవ్య పద్ధతులలో శిక్షణ.',
    'An opportunity to explore traditional agricultural knowledge, natural farming methods and sustainable practices.': 'సాంప్రదాయ వ్యవసాయ జ్ఞానం, సహజ వ్యవసాయ పద్ధతులు మరియు సుస్థిర పద్ధతులను అన్వేషించే అవకాశం.',
    'Spreading Awareness': 'అవగాహన వ్యాప్తి',
    'Approximately 100 Health and Food Awareness Camps.': 'సుమారు 100 ఆరోగ్య మరియు ఆహార అవగాహన శిబిరాలు.',
    'Participation in health and food awareness initiatives aimed at encouraging traditional food habits, natural living and greater awareness among communities.': 'సాంప్రదాయ ఆహార అలవాట్లు, సహజ జీవనం మరియు సమాజాల్లో ఎక్కువ అవగాహనను ప్రోత్సహించే లక్ష్యంతో ఆరోగ్య మరియు ఆహార అవగాహన కార్యక్రమాల్లో పాల్గొనడం.',
    'Entrepreneurial Journey': 'వ్యవస్థాపక ప్రయాణం',
    'Establishment of Swadeshi Natural Products': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్ స్థాపన',
    'The development of Swadeshi Natural Products marked an important step in transforming years of experience, learning and interest in traditional food practices into an entrepreneurial initiative.': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్ అభివృద్ధి, సంవత్సరాల అనుభవం, నేర్చుకోవడం మరియు సాంప్రదాయ ఆహార పద్ధతుల పట్ల ఆసక్తిని ఒక వ్యవస్థాపక కార్యక్రమంగా మార్చడంలో ఒక ముఖ్యమైన అడుగు.',
    'The objective was to bring wholesome groceries and natural products closer to households while encouraging responsible sourcing and supporting traditional producers.': 'లక్ష్యం పోషకమైన కిరాణా మరియు సహజ ఉత్పత్తులను గృహాలకు మరింత దగ్గరగా తీసుకురావడం, బాధ్యతాయుత సోర్సింగ్‌ను ప్రోత్సహించడం మరియు సాంప్రదాయ ఉత్పత్తిదారులకు మద్దతు ఇవ్వడం.',
    'Continuing the Journey': 'ప్రయాణం కొనసాగుతోంది',
    'A phase of continued business development, recognitions, media appearances and community initiatives.': 'నిరంతర వ్యాపార అభివృద్ధి, గుర్తింపులు, మీడియా హాజరు మరియు సామాజిక కార్యక్రమాల దశ.',
    'Our Contributions': 'మా కృషి',
    'Creating Awareness, Inspiring Change': 'అవగాహన సృష్టించడం, మార్పును ప్రేరేపించడం',
    'We believe that awareness and education are important steps towards encouraging healthier lifestyles and responsible food choices. Our journey has included initiatives such as:': 'ఆరోగ్యకరమైన జీవనశైలి మరియు బాధ్యతాయుత ఆహార ఎంపికలను ప్రోత్సహించే దిశగా అవగాహన మరియు విద్య ముఖ్యమైన అడుగులని మేము నమ్ముతాము. మా ప్రయాణంలో ఇటువంటి కార్యక్రమాలు ఉన్నాయి:',
    'Health & Food Awareness': 'ఆరోగ్య & ఆహార అవగాహన',
    'Approximately 100 health and food awareness camps during 2017–2018.': '2017–2018 సమయంలో సుమారు 100 ఆరోగ్య మరియు ఆహార అవగాహన శిబిరాలు.',
    'Natural Farming Awareness': 'సహజ వ్యవసాయ అవగాహన',
    'Encouraging awareness of natural farming practices and traditional agricultural knowledge.': 'సహజ వ్యవసాయ పద్ధతులు మరియు సాంప్రదాయ వ్యవసాయ జ్ఞానం పట్ల అవగాహనను ప్రోత్సహించడం.',
    'Traditional Food Practices': 'సాంప్రదాయ ఆహార పద్ధతులు',
    'Promoting awareness of traditional Indian food habits and indigenous food varieties.': 'సాంప్రదాయ భారతీయ ఆహార అలవాట్లు మరియు దేశీయ ఆహార రకాలపై అవగాహనను పెంచడం.',
    'Natural Living': 'సహజ జీవనం',
    'Encouraging people to reconnect with nature and understand the importance of conscious food choices.': 'ప్రజలను ప్రకృతితో తిరిగి కలపడం మరియు సజాగ్రత ఆహార ఎంపికల ప్రాముఖ్యతను అర్థం చేసుకోవడం ప్రోత్సహించడం.',
    'Recognition & Appreciation': 'గుర్తింపు & ప్రశంస',
    'Every Recognition Inspires Us to Move Forward': 'ప్రతి గుర్తింపు మమ్మల్ని ముందుకు సాగేలా ప్రేరేపిస్తుంది',
    'Our journey continues to be shaped by learning, community participation, business development and recognition. This section celebrates the recognitions and milestones associated with Swadeshi Natural Products and its founder.': 'మా ప్రయాణం నేర్చుకోవడం, సామాజిక భాగస్వామ్యం, వ్యాపార అభివృద్ధి మరియు గుర్తింపు ద్వారా రూపొందుతూనే ఉంది. ఈ విభాగం స్వదేశీ నేచురల్ ప్రొడక్ట్స్ మరియు దాని స్థాపకుడికి సంబంధించిన గుర్తింపులు మరియు మైలురాళ్లను జరుపుకుంటుంది.',
    'Business Awards and Recognitions': 'వ్యాపార పురస్కారాలు మరియు గుర్తింపులు',
    'Membership Certificates': 'సభ్యత్వ ధృవపత్రాలు',
    'Industry and Association Memberships': 'పరిశ్రమ మరియు సంఘ సభ్యత్వాలు',
    'Media Appearances': 'మీడియా హాజరు',
    'Newspaper and Magazine Features': 'వార్తాపత్రిక మరియు పత్రికా ప్రత్యేకతలు',
    'Community Recognition': 'సామాజిక గుర్తింపు',
    'Individual awards, certificates, publications and recognition details will be displayed with their respective supporting documents.': 'వ్యక్తిగత పురస్కారాలు, ధృవపత్రాలు, ప్రచురణలు మరియు గుర్తింపు వివరాలు వాటి సంబంధిత మద్దతు పత్రాలతో ప్రదర్శించబడతాయి.',
    'Our Inspirations': 'మా ప్రేరణలు',
    'Guided by Traditional Wisdom and Timeless Values': 'సాంప్రదాయ జ్ఞానం మరియు కాలాతీత విలువలచే మార్గనిర్దేశితం',
    'Shri Rajiv Dixit': 'శ్రీ రాజీవ్ దీక్షిత్',
    'Padma Shri Subhash Palekar': 'పద్మశ్రీ సుభాష్ పాలేకర్',
    'Yoga Guru Sri Rishi Prabhakar': 'యోగా గురు శ్రీ రిషి ప్రభాకర్',
    'Our philosophy is influenced by individuals and movements that have encouraged traditional Indian living, sustainable agriculture and holistic development.': 'సాంప్రదాయ భారతీయ జీవనం, సుస్థిర వ్యవసాయం మరియు సమగ్ర అభివృద్ధిని ప్రోత్సహించిన వ్యక్తులు మరియు ఉద్యమాలచే మా తత్వం ప్రభావితమైంది.',
    'Inspired by the Swadeshi movement, traditional Indian living and the importance of indigenous knowledge.': 'స్వదేశీ ఉద్యమం, సాంప్రదాయ భారతీయ జీవనం మరియు దేశీయ జ్ఞానం యొక్క ప్రాముఖ్యత ద్వారా ప్రేరేపితం.',
    'Inspired by natural farming practices, sustainable agriculture and traditional agricultural wisdom.': 'సహజ వ్యవసాయ పద్ధతులు, సుస్థిర వ్యవసాయం మరియు సాంప్రదాయ వ్యవసాయ జ్ఞానం ద్వారా ప్రేరేపితం.',
    'Inspired by holistic living, personal development and a balanced approach towards life.': 'సమగ్ర జీవనం, వ్యక్తిగత అభివృద్ధి మరియు జీవితం పట్ల సమతుల్య దృష్టికోణం ద్వారా ప్రేరేపితం.',
    'These inspirations continue to strengthen our interest in traditional knowledge, natural living and responsible practices.': 'ఈ ప్రేరణలు సాంప్రదాయ జ్ఞానం, సహజ జీవనం మరియు బాధ్యతాయుత పద్ధతుల పట్ల మా ఆసక్తిని బలపరుస్తూనే ఉన్నాయి.',
    'Looking Ahead': 'ముందుకు చూస్తూ',
    'Every milestone in our journey represents an opportunity to learn, improve and move forward.': 'మా ప్రయాణంలోని ప్రతి మైలురాయి నేర్చుకోవడానికి, మెరుగుపరచడానికి మరియు ముందుకు సాగడానికి ఒక అవకాశం.',
    'As Swadeshi Natural Products continues to develop, we remain focused on our commitment to customers, farmers, traditional producers and the larger natural food community.': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్ అభివృద్ధి చెందుతున్న కొద్దీ, వినియోగదారులు, రైతులు, సాంప్రదాయ ఉత్పత్తిదారులు మరియు విస్తృత సహజ ఆహార సమాజం పట్ల మా నిబద్ధతపై దృష్టి కేంద్రీకరించాము.',
    'Our journey continues, guided by tradition and inspired by nature.': 'మా ప్రయాణం కొనసాగుతోంది, సంప్రదాయంచే మార్గనిర్దేశితమై, ప్రకృతిచే ప్రేరేపితమై.',
    'Be a Part of Our Journey': 'మా ప్రయాణంలో భాగం అవ్వండి',
    'Explore our products, learn about our philosophy and join us in our commitment towards natural living.': 'మా ఉత్పత్తులను అన్వేషించండి, మా తత్వం గురించి తెలుసుకోండి మరియు సహజ జీవనం పట్ల మా నిబద్ధతలో మాతో చేరండి.',

    /* ── Goals page ───────────────────────────────────────────────── */
    'Building a Healthier Future Through Nature, Tradition and Innovation.': 'ప్రకృతి, సంప్రదాయం మరియు ఆవిష్కరణ ద్వారా ఆరోగ్యకరమైన భవిష్యత్తును నిర్మించడం.',
    'At Swadeshi Natural Products, we believe that the future of healthy living begins with reconnecting to our traditional food practices and making wholesome products accessible to every household.': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్‌లో, ఆరోగ్యకరమైన జీవన భవిష్యత్తు మన సాంప్రదాయ ఆహార పద్ధతులతో తిరిగి కలవడం మరియు పోషకమైన ఉత్పత్తులను ప్రతి ఇంటికి అందుబాటులో ఉంచడంతో మొదలవుతుందని మేము నమ్ముతాము.',
    "Our goals are driven by a larger purpose: to encourage responsible food choices, support natural farmers, preserve India's agricultural heritage and build a trusted national brand in natural food and traditional lifestyle products.": 'మా లక్ష్యాలు ఒక పెద్ద లక్ష్యంచే ప్రేరేపితమవుతాయి: బాధ్యతాయుత ఆహార ఎంపికలను ప్రోత్సహించడం, సహజ రైతులకు మద్దతు ఇవ్వడం, భారతదేశ వ్యవసాయ వారసత్వాన్ని కాపాడటం మరియు సహజ ఆహార మరియు సాంప్రదాయ జీవనశైలి ఉత్పత్తులలో విశ్వసనీయ జాతీయ బ్రాండ్‌ను నిర్మించడం.',
    'We see our growth not just as a business opportunity, but as an opportunity to create meaningful connections between farmers, producers and consumers.': 'మా వృద్ధిని కేవలం వ్యాపార అవకాశంగానే కాకుండా, రైతులు, ఉత్పత్తిదారులు మరియు వినియోగదారుల మధ్య అర్థవంతమైన సంబంధాలను సృష్టించే అవకాశంగా మేము చూస్తాము.',
    'Our Vision': 'మా దృష్టి',
    'A Healthier India, Rooted in Tradition.': 'ఆరోగ్యకరమైన భారతదేశం, సంప్రదాయంలో పాతుకుపోయినది.',
    'To establish Swadeshi Natural Products as a trusted national brand in natural food and traditional lifestyle products, making wholesome groceries accessible to families across India while supporting farmers and protecting nature.': 'సహజ ఆహార మరియు సాంప్రదాయ జీవనశైలి ఉత్పత్తులలో స్వదేశీ నేచురల్ ప్రొడక్ట్స్‌ను విశ్వసనీయ జాతీయ బ్రాండ్‌గా స్థాపించడం, రైతులకు మద్దతు ఇస్తూ మరియు ప్రకృతిని కాపాడుతూ భారతదేశం అంతటా కుటుంబాలకు పోషకమైన కిరాణాను అందుబాటులో ఉంచడం.',
    'We envision a future where traditional food knowledge, responsible sourcing and natural agricultural practices become an integral part of everyday household choices.': 'సాంప్రదాయ ఆహార జ్ఞానం, బాధ్యతాయుత సోర్సింగ్ మరియు సహజ వ్యవసాయ పద్ధతులు ప్రతి ఇంటి దైనందిన ఎంపికల్లో అంతర్భాగంగా మారే భవిష్యత్తును మేము ఊహిస్తున్నాము.',
    'Our Mission': 'మా లక్ష్యం',
    'What We Aim to Achieve': 'మేము సాధించాలనుకునేది',
    'Healthy Food for Every Household': 'ప్రతి ఇంటికి ఆరోగ్యకరమైన ఆహారం',
    'Bring traditionally processed and responsibly sourced food products to every household, making wholesome grocery choices more accessible to families.': 'సాంప్రదాయికంగా ప్రాసెస్ చేసిన మరియు బాధ్యతాయుతంగా సేకరించిన ఆహార ఉత్పత్తులను ప్రతి ఇంటికి తీసుకురావడం, కుటుంబాలకు పోషకమైన కిరాణా ఎంపికలను మరింత అందుబాటులో ఉంచడం.',
    'Supporting Natural Farmers': 'సహజ రైతులకు మద్దతు',
    'Build stronger connections with natural farmers and rural producers while encouraging responsible agricultural practices and supporting rural entrepreneurship.': 'సహజ రైతులు మరియు గ్రామీణ ఉత్పత్తిదారులతో బలమైన సంబంధాలను నిర్మించడం, బాధ్యతాయుత వ్యవసాయ పద్ధతులను ప్రోత్సహించడం మరియు గ్రామీణ వ్యవస్థాపకత్వానికి మద్దతు ఇవ్వడం.',
    'Preserving Indian Agricultural Heritage': 'భారతీయ వ్యవసాయ వారసత్వాన్ని కాపాడటం',
    "Promote awareness and preserve indigenous rice, millet and seed varieties that represent India's rich agricultural and food heritage.": 'భారతదేశ సంపన్న వ్యవసాయ మరియు ఆహార వారసత్వాన్ని ప్రతిబింబించే దేశీయ బియ్యం, చిరుధాన్యం మరియు విత్తన రకాలపై అవగాహనను పెంచడం మరియు వాటిని కాపాడటం.',
    'Encouraging Sustainable Agriculture': 'సుస్థిర వ్యవసాయాన్ని ప్రోత్సహించడం',
    'Promote indigenous cow protection, traditional agricultural knowledge and environmentally responsible farming practices.': 'దేశీ ఆవు రక్షణ, సాంప్రదాయ వ్యవసాయ జ్ఞానం మరియు పర్యావరణ పరంగా బాధ్యతాయుత వ్యవసాయ పద్ధతులను ప్రోత్సహించడం.',
    'Creating Food Awareness': 'ఆహార అవగాహన సృష్టించడం',
    'Educate families about balanced food habits, traditional food practices and the importance of conscious food choices.': 'సమతుల్య ఆహార అలవాట్లు, సాంప్రదాయ ఆహార పద్ధతులు మరియు సజాగ్రత ఆహార ఎంపికల ప్రాముఖ్యత గురించి కుటుంబాలకు అవగాహన కల్పించడం.',
    'Building a Nationwide Network': 'దేశవ్యాప్త నెట్‌వర్క్ నిర్మాణం',
    'Develop a strong nationwide presence through Swadeshi retail stores, franchise opportunities, wholesale networks and distribution partnerships.': 'స్వదేశీ రిటైల్ స్టోర్లు, ఫ్రాంచైజీ అవకాశాలు, హోల్‌సేల్ నెట్‌వర్క్‌లు మరియు పంపిణీ భాగస్వామ్యాల ద్వారా బలమైన దేశవ్యాప్త ఉనికిని పెంచడం.',
    'Our Business Goals': 'మా వ్యాపార లక్ష్యాలు',
    'Growing with Purpose. Expanding with Responsibility.': 'లక్ష్యంతో వృద్ధి. బాధ్యతతో విస్తరణ.',
    'Our long-term business ambitions are focused on building a sustainable and trusted brand with a strong presence across India.': 'మా దీర్ఘకాలిక వ్యాపార ఆశయాలు భారతదేశం అంతటా బలమైన ఉనికితో సుస్థిర మరియు విశ్వసనీయ బ్రాండ్‌ను నిర్మించడంపై కేంద్రీకృతమై ఉన్నాయి.',
    '₹100 CRORE': '₹100 కోట్లు',
    'Our stated future annual sales ambition reflects our aspiration to develop Swadeshi Natural Products into a significant national brand in the natural food and traditional grocery sector.': 'మా ప్రకటిత భవిష్యత్ వార్షిక అమ్మకాల ఆశయం, సహజ ఆహార మరియు సాంప్రదాయ కిరాణా రంగంలో స్వదేశీ నేచురల్ ప్రొడక్ట్స్‌ను ఒక ప్రధాన జాతీయ బ్రాండ్‌గా అభివృద్ధి చేయాలనే మా ఆశను ప్రతిబింబిస్తుంది.',
    'To work towards this ambition, we are focused on four major growth pillars.': 'ఈ ఆశయం వైపు పని చేయడానికి, మేము నాలుగు ప్రధాన వృద్ధి స్తంభాలపై దృష్టి పెట్టాము.',
    '1. Retail Expansion': '1. రిటైల్ విస్తరణ',
    'Build a wider retail presence through Swadeshi Natural Products stores and make our products accessible to more households.': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్ స్టోర్ల ద్వారా విస్తృత రిటైల్ ఉనికిని నిర్మించడం మరియు మా ఉత్పత్తులను మరిన్ని గృహాలకు అందుబాటులో ఉంచడం.',
    '2. Franchise Network': '2. ఫ్రాంచైజీ నెట్‌వర్క్',
    'Develop franchise opportunities for entrepreneurs who share our interest in traditional food, natural products and responsible business practices.': 'సాంప్రదాయ ఆహారం, సహజ ఉత్పత్తులు మరియు బాధ్యతాయుత వ్యాపార పద్ధతుల పట్ల మా ఆసక్తిని పంచుకునే వ్యవస్థాపకులకు ఫ్రాంచైజీ అవకాశాలను అభివృద్ధి చేయడం.',
    '3. Wholesale & Distribution': '3. హోల్‌సేల్ & పంపిణీ',
    'Strengthen our wholesale and distribution network to connect with retailers, business partners and customers across different markets.': 'వివిధ మార్కెట్లలో రిటైలర్లు, వ్యాపార భాగస్వాములు మరియు వినియోగదారులతో కలవడానికి మా హోల్‌సేల్ మరియు పంపిణీ నెట్‌వర్క్‌ను బలపరచడం.',
    '4. Nationwide Presence': '4. దేశవ్యాప్త ఉనికి',
    'Expand our reach across India through online retail, distribution partnerships and a growing network of physical stores.': 'ఆన్‌లైన్ రిటైల్, పంపిణీ భాగస్వామ్యాలు మరియు పెరుగుతున్న భౌతిక స్టోర్ల నెట్‌వర్క్ ద్వారా భారతదేశం అంతటా మా పరిధిని విస్తరించడం.',
    'Our Commitment to Farmers': 'రైతుల పట్ల మా నిబద్ధత',
    "We believe that farmers and rural producers are important contributors to India's food ecosystem.": 'భారతదేశ ఆహార వ్యవస్థకు రైతులు మరియు గ్రామీణ ఉత్పత్తిదారులు ముఖ్యమైన తోడ్పాటు దారులని మేము నమ్ముతాము.',
    'Our commitment is to encourage stronger connections between natural farmers, traditional producers and consumers.': 'సహజ రైతులు, సాంప్రదాయ ఉత్పత్తిదారులు మరియు వినియోగదారుల మధ్య బలమైన సంబంధాలను ప్రోత్సహించడం మా నిబద్ధత.',
    'We aspire to support rural entrepreneurship, promote awareness of natural farming and contribute towards preserving traditional agricultural knowledge.': 'గ్రామీణ వ్యవస్థాపకత్వానికి మద్దతు ఇవ్వడం, సహజ వ్యవసాయంపై అవగాహన పెంచడం మరియు సాంప్రదాయ వ్యవసాయ జ్ఞానాన్ని కాపాడటంలో తోడ్పడాలని మేము ఆశిస్తున్నాము.',
    'Our Commitment to Customers': 'వినియోగదారుల పట్ల మా నిబద్ధత',
    'Customer trust is at the heart of our growth. We aim to provide a dependable shopping experience through:': 'వినియోగదారు విశ్వాసం మా వృద్ధి హృదయంలో ఉంది. వీటి ద్వారా నమ్మదగిన షాపింగ్ అనుభవాన్ని అందించడం మా లక్ష్యం:',
    'Carefully selected product offerings.': 'జాగ్రత్తగా ఎంపిక చేసిన ఉత్పత్తి ఆఫర్లు.',
    'Responsible sourcing practices.': 'బాధ్యతాయుత సోర్సింగ్ పద్ధతులు.',
    'Transparent product information.': 'పారదర్శక ఉత్పత్తి సమాచారం.',
    'Convenient online shopping.': 'సౌకర్యవంతమైన ఆన్‌లైన్ షాపింగ్.',
    'Reliable customer support.': 'నమ్మదగిన వినియోగదారు మద్దతు.',
    'Long-term customer relationships.': 'దీర్ఘకాలిక వినియోగదారు సంబంధాలు.',
    'Our objective is to become a trusted grocery destination for families looking for natural and traditional food products.': 'సహజ మరియు సాంప్రదాయ ఆహార ఉత్పత్తులను వెతుకుతున్న కుటుంబాలకు విశ్వసనీయ కిరాణా గమ్యస్థానంగా మారడం మా లక్ష్యం.',
    'Our Commitment to the Future': 'భవిష్యత్తు పట్ల మా నిబద్ధత',
    'Growing Together, Naturally.': 'కలిసి, సహజంగా వృద్ధి చెందడం.',
    'At Swadeshi Natural Products, we believe that healthier families begin with better food choices.': 'స్వదేశీ నేచురల్ ప్రొడక్ట్స్‌లో, ఆరోగ్యకరమైన కుటుంబాలు మెరుగైన ఆహార ఎంపికలతో మొదలవుతాయని మేము నమ్ముతాము.',
    'Our journey is driven by a commitment to traditional food wisdom, responsible sourcing, farmer empowerment and sustainable living.': 'మా ప్రయాణం సాంప్రదాయ ఆహార జ్ఞానం, బాధ్యతాయుత సోర్సింగ్, రైతు సాధికారత మరియు సుస్థిర జీవనం పట్ల నిబద్ధతచే నడపబడుతుంది.',
    'As we grow, our focus remains on building lasting relationships with customers, supporting rural producers and making natural products accessible to households across India.': 'మేము ఎదుగుతున్న కొద్దీ, వినియోగదారులతో శాశ్వత సంబంధాలను నిర్మించడం, గ్రామీణ ఉత్పత్తిదారులకు మద్దతు ఇవ్వడం మరియు భారతదేశం అంతటా గృహాలకు సహజ ఉత్పత్తులను అందుబాటులో ఉంచడంపై మా దృష్టి కొనసాగుతుంది.',
    'We aspire to build an organisation that combines traditional Indian values with modern business practices, creating opportunities for farmers, entrepreneurs, partners and consumers.': 'సాంప్రదాయ భారతీయ విలువలను ఆధునిక వ్యాపార పద్ధతులతో కలిపే సంస్థను నిర్మించాలని, రైతులు, వ్యవస్థాపకులు, భాగస్వాములు మరియు వినియోగదారులకు అవకాశాలను సృష్టించాలని మేము ఆశిస్తున్నాము.',
    'Join Us in Building a Better Tomorrow': 'మెరుగైన రేపటిని నిర్మించడంలో మాతో చేరండి',
    'Whether you are a customer, farmer, retailer, distributor or aspiring business partner, there is an opportunity to be part of our journey. Together, we can work towards a future that values nature, respects tradition and encourages healthier living.': 'మీరు వినియోగదారు, రైతు, రిటైలర్, పంపిణీదారు లేదా ఆశావహ వ్యాపార భాగస్వామి అయినా, మా ప్రయాణంలో భాగం అయ్యే అవకాశం ఉంది. కలిసి, ప్రకృతిని గౌరవించే, సంప్రదాయాన్ని గౌరవించే మరియు ఆరోగ్యకరమైన జీవనాన్ని ప్రోత్సహించే భవిష్యత్తు వైపు మనం పని చేయగలము.',

    /* ── Events page ──────────────────────────────────────────────── */
    'Back to Store': 'స్టోర్‌కు తిరిగి',
    'Our Events': 'మా కార్యక్రమాలు',
    'Wellness Events & Experiences': 'ఆరోగ్య కార్యక్రమాలు & అనుభవాలు',
    'Join us for inspiring sessions, workshops and community events to learn, heal and live a more natural life.': 'నేర్చుకోవడానికి, ఆరోగ్యం పొందడానికి మరియు మరింత సహజ జీవితం గడపడానికి ప్రేరణాత్మక సెషన్లు, వర్క్‌షాప్‌లు మరియు సామాజిక కార్యక్రమాలలో మాతో చేరండి.',
    'All Events': 'అన్ని కార్యక్రమాలు',
    'Workshops': 'వర్క్‌షాప్‌లు',
    'Yoga & Wellness': 'యోగా & ఆరోగ్యం',
    'Community': 'సమాజం',
    'Upcoming Events': 'రాబోయే కార్యక్రమాలు',
    'Past Events': 'గత కార్యక్రమాలు',
    'Event': 'కార్యక్రమం',
    'Past': 'గతం',
    'Event concluded': 'కార్యక్రమం ముగిసింది',
    'Photos & Videos →': 'ఫోటోలు & వీడియోలు →',
    'Register Now →': 'ఇప్పుడే నమోదు చేసుకోండి →',
    'Register Now': 'ఇప్పుడే నమోదు చేసుకోండి',
    'Registering…': 'నమోదు అవుతోంది…',
    'Registered ✓': 'నమోదు చేయబడింది ✓',
    'Register for this Event': 'ఈ కార్యక్రమం కోసం నమోదు చేసుకోండి',
    'Full name': 'పూర్తి పేరు',
    'Your full name': 'మీ పూర్తి పేరు',
    'Email': 'ఇమెయిల్',
    'Phone number': 'ఫోన్ నంబర్',
    '10-digit mobile number': '10 అంకెల మొబైల్ నంబర్',
    'Gender': 'లింగం',
    'Select gender': 'లింగాన్ని ఎంచుకోండి',
    'Male': 'పురుషుడు',
    'Female': 'స్త్రీ',
    'Other': 'ఇతర',
    'Expert Guidance': 'నిపుణుల మార్గదర్శనం',
    'Learn from wellness experts': 'ఆరోగ్య నిపుణుల నుండి నేర్చుకోండి',
    'Community Connect': 'సమాజ అనుబంధం',
    'Meet like-minded people': 'సమాన ఆలోచనలు గల వ్యక్తులను కలవండి',
    'Hands-on Experience': 'ప్రత్యక్ష అనుభవం',
    'Practical, real-world learning': 'ఆచరణాత్మక, వాస్తవ ప్రపంచ అభ్యాసం',
    'A Healthier You': 'మరింత ఆరోగ్యకరమైన మీరు',
    'Take home lasting value': 'శాశ్వత విలువను ఇంటికి తీసుకెళ్లండి',
    'No upcoming events right now': 'ప్రస్తుతం రాబోయే కార్యక్రమాలు లేవు',
    'New events will appear here as soon as they are announced.': 'ప్రకటించిన వెంటనే కొత్త కార్యక్రమాలు ఇక్కడ కనిపిస్తాయి.',
    'No events in this category': 'ఈ వర్గంలో కార్యక్రమాలు లేవు',
    'Try a different filter to see more events.': 'మరిన్ని కార్యక్రమాలను చూడటానికి వేరే ఫిల్టర్‌ను ప్రయత్నించండి.',
    'Please enter your full name.': 'దయచేసి మీ పూర్తి పేరును నమోదు చేయండి.',
    'Please enter a valid email address.': 'దయచేసి చెల్లుబాటు అయ్యే ఇమెయిల్ చిరునామాను నమోదు చేయండి.',
    'Please enter a valid phone number.': 'దయచేసి చెల్లుబాటు అయ్యే ఫోన్ నంబర్‌ను నమోదు చేయండి.',
    'Please select a gender.': 'దయచేసి లింగాన్ని ఎంచుకోండి.',
    'Could not complete registration.': 'నమోదు పూర్తి కాలేదు.',
    'Something went wrong. Please try again.': 'ఏదో తప్పు జరిగింది. దయచేసి మళ్లీ ప్రయత్నించండి.'
  };

  /* ------------------------------------------------------------------ *
   *  Translation engine                                                 *
   * ------------------------------------------------------------------ */
  function normalizeKey(text) {
    return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  }

  function currentDict() {
    return currentLanguage === 'te' ? TE : HI;
  }

  function lookupTranslation(text) {
    return currentDict()[normalizeKey(text)];
  }

  function t(text) {
    if (currentLanguage === 'en') return text;
    return currentDict()[normalizeKey(text)] || text;
  }

  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1 };
  var I18N_ATTR_SELECTOR = '[placeholder], [title]';

  // Remembers the original English text so we can switch back to English
  // without losing content.
  function translateTextNode(node) {
    if (!node.__i18nEn) node.__i18nEn = node.nodeValue;
    var en = node.__i18nEn;
    var trimmed = en.trim();
    if (!trimmed) return;
    if (currentLanguage === 'en') {
      node.nodeValue = en;
    } else {
      var translated = lookupTranslation(trimmed);
      node.nodeValue = translated ? en.replace(trimmed, translated) : en;
    }
  }

  function translateAttributes(root) {
    if (!root.querySelectorAll) return;
    root.querySelectorAll(I18N_ATTR_SELECTOR).forEach(function (el) {
      ['placeholder', 'title'].forEach(function (attr) {
        if (!el.hasAttribute(attr)) return;
        var store = 'i18n' + attr;
        if (!el.dataset[store]) el.dataset[store] = el.getAttribute(attr);
        var source = el.dataset[store];
        var translated = currentLanguage === 'en' ? null : lookupTranslation(source);
        el.setAttribute(attr, translated || source);
      });
    });
  }

  function translateDom(root) {
    if (!root) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var parent = n.parentElement;
        if (!parent || SKIP_TAGS[parent.tagName]) return NodeFilter.FILTER_REJECT;
        if (parent.closest('[data-no-translate]')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    var current;
    while ((current = walker.nextNode())) nodes.push(current);
    nodes.forEach(translateTextNode);
    translateAttributes(root);
  }

  var observer = null;

  // Keep dynamically rendered content translated (event cards, modal text…).
  function initObserver() {
    if (observer || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver(function (mutations) {
      if (currentLanguage === 'en') return;
      mutations.forEach(function (m) {
        if (!m.addedNodes) return;
        m.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) translateDom(node);
          else if (node.nodeType === 3) translateTextNode(node);
        });
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // Language cycle: English → Hindi → Telugu → English. The toggle button
  // always shows the language the next click will switch to.
  var LANGUAGE_CYCLE = ['en', 'hi', 'te'];

  function languageToggleInfo(lang) {
    if (lang === 'en') return { label: 'हि', title: 'हिंदी में बदलें' };
    if (lang === 'hi') return { label: 'తె', title: 'తెలుగులోకి మారండి' };
    return { label: 'EN', title: 'Switch to English' };
  }

  function applyLanguage() {
    document.documentElement.lang = currentLanguage;
    var info = languageToggleInfo(currentLanguage);
    document.querySelectorAll('.lang-toggle').forEach(function (toggle) {
      toggle.textContent = info.label;
      toggle.title = info.title;
    });
    translateDom(document.body);
  }

  function setup() {
    var toggles = document.querySelectorAll('.lang-toggle');
    toggles.forEach(function (toggle) {
      toggle.addEventListener('click', function () {
        var nextIndex = (LANGUAGE_CYCLE.indexOf(currentLanguage) + 1) % LANGUAGE_CYCLE.length;
        currentLanguage = LANGUAGE_CYCLE[nextIndex];
        localStorage.setItem(LANGUAGE_KEY, currentLanguage);
        applyLanguage();
      });
    });
    initObserver();
    applyLanguage();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }

  // Exposed so page scripts (e.g. the events page) can translate their own
  // dynamically generated strings.
  window.SwadeshiI18n = {
    t: t,
    applyLanguage: applyLanguage,
    getLanguage: function () { return currentLanguage; }
  };
}());
