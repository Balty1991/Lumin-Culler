# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# ─────────────────────────────────────────────────────────────────────────────
# Reguli de pastrare pentru R8, adaugate odata cu minifyEnabled=true.
#
# De ce a fost pornit R8: optimizarea codului (DEX) e unul dintre cele trei
# praguri de calitate anuntate de Google Play pentru februarie 2027. Pana acum
# build-ul de release avea minifyEnabled=false, adica exact ce semnaleaza Play
# ca "limited DEX optimization".
#
# De ce regulile de mai jos NU sunt optionale: Capacitor gaseste plugin-urile
# prin REFLEXIE, dupa numele clasei si dupa adnotari. R8 nu are cum sa vada acele
# legaturi — pentru el o clasa la care nimeni nu se refera direct e cod mort, si
# o sterge sau ii schimba numele. Rezultatul ar fi fost o aplicatie care
# porneste, dar in care nicio analiza nativa nu mai raspunde: exact bug-ul cu
# plugin-ul de segmentare neinregistrat, doar ca la scara, si numai in release.
# ─────────────────────────────────────────────────────────────────────────────

# Puntea Capacitor: clasele, adnotarile si metodele expuse catre JS.
#
# Regula larga `-keep class com.getcapacitor.** { *; }` a fost SCOASA la
# 18 dec. 2026 (strangere treptata dupa lansarea versiunii 55, cand Play
# masura optimizarea R8 la 41% si obscurizarea la 42%): tinea intreg
# interiorul Capacitor neredenumit si nesters, desi legaturile prin reflexie
# sunt acoperite de cele trei reguli tintite care raman mai jos (clasele cu
# @CapacitorPlugin, metodele @PluginMethod si subclasele de Plugin), iar
# Capacitor isi trimite singur regulile de consumator in AAR. Verificarea:
# testul smoke din CI (APK trecut prin R8, pornire + analiza pe emulator)
# si un APK minificat pe telefon, inainte de orice AAB. Daca o cale a
# puntii cade doar in release, reparatia e un -keep tintit pe clasa din
# urma de stiva, nu regula larga inapoi.
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod public <methods>;
}
-keep class * extends com.getcapacitor.Plugin { *; }

# Plugin-urile locale — R8 pasul 4 (18 dec. 2026): regula larga
# `-keep class com.luminculler.app.plugins.** { *; }` a fost SCOASA. Istoric:
# regulile de pastrare au aparut odata cu pornirea R8, din cauza bug-ului cu
# plugin-ul de segmentare neinregistrat in release; dar regula larga pentru
# pluginurile locale nu e consemnata nicaieri in fisierul asta ca fiind cea
# care a reparat o cadere — spre deosebire de ML Kit/billing/cordova, nu a
# fost niciodata scoasa si pusa la loc dupa un esec. Ce protejeaza puntea
# acum: toate pluginurile locale sunt inregistrate in MainActivity prin
# referinta directa de clasa (registerPlugin(X.class), 27 de pluginuri —
# niciunul prin Class.forName sau nume-string), deci R8 vede legaturile;
# clasele de plugin raman pastrate cu toti membrii de regulile tintite de
# mai sus (cele cu @CapacitorPlugin, subclasele de Plugin, metodele
# @PluginMethod), iar clasele ajutatoare din pachetul plugins (CrashLog,
# serviciul de fundal, clasele de date) sunt atinse prin referinte directe
# din codul pastrat. Judecatorul e CI (build + smoke pe emulator, care
# ruleaza analiza prin pluginuri). Daca o cale a puntii cade doar in
# release, urma de stiva arata clasa exacta, iar reparatia e un -keep
# TINTIT pe ea — NU regula larga inapoi.
-keep class com.luminculler.app.MainActivity { *; }
# ModelRegistry e un `object` Kotlin chemat din Java ca `ModelRegistry.INSTANCE`
# (vezi onTrimMemory in MainActivity). Interoperarea aceea trece prin campul
# static INSTANCE, exact genul de lucru pe care optimizarile de singleton il
# rescriu — si e printre suspectii pentru inchiderea fortata la pornire.
# Se pastreaza explicit, indiferent ce mai face R8.
-keep class com.luminculler.app.ModelRegistry { *; }
-keep class com.luminculler.app.ReleasableModel { *; }

# Cordova: fără regulă proprie din 3.6.2. Capacitor trimite deja
# `-keep public class * extends org.apache.cordova.*`, iar aplicația nu are pluginuri Cordova.

# MediaPipe isi incarca modelele si delegatii prin reflexie si JNI, fara reguli
# proprii: numele raman neschimbate, altfel legarea la .so pica in executie.
#
# ML Kit NU mai e pastrat intreg (noiembrie 2026): trimite singur regulile tintite
# (native <methods>, campurile de protobuf, @UsedByReflection), iar regula noastra
# larga tinea 7293 de clase neredenumite si cobora obscurizarea sub pragul Play de
# 25%. Verificat pe emulator, pe copia de release (tipul „smoke”): pornire, import
# de poze si analiza. Daca vreo cale ML Kit cade in release, urma de stiva arata
# clasa, iar reparatia e un -keep pe ea, nu inapoi pe tot pachetul.
# Strânse în 3.6.2 (raportul R8 pe pachete: MediaPipe 857 de clase, protobuf 364, iar Play
# măsura optimizarea la 44%). Rămân întregi doar părțile pe care codul nativ le caută
# după nume (JNI): framework-ul (Graph, Packet, PacketGetter, AndroidAssetUtil...) și
# nucleul tasks (TaskRunner, ModelResourcesCache). Restul MediaPipe (FaceLandmarker,
# ImageSegmenter, PoseLandmarker, rezultatele lor) e cod Java obișnuit și poate fi
# redenumit. Protobuf-lite citește câmpurile mesajelor după nume (reflexie), deci se
# păstrează câmpurile oricărui mesaj, nu tot runtime-ul. Dacă pică ceva pe telefon,
# urma de stivă arată clasa: un -keep pe ea, nu înapoi pe tot pachetul.
-keep class com.google.mediapipe.framework.** { *; }
-keep class com.google.mediapipe.tasks.core.** { *; }
# ML Kit Image Labeling, păstrat țintit (25 nov.): autotestul de pe emulator a arătat că, fără
# reguli, etichetarea cade în release („getClass() on a null object reference”), iar cu tot ML
# Kit păstrat merge. Doar etichetarea și părțile comune de vision, nu tot ML Kit (care ținea
# 7293 de clase neredenumite).
-keep class com.google.mlkit.vision.label.** { *; }
-keep class com.google.mlkit.vision.common.** { *; }
-keep class com.google.mlkit.common.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_label** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_common** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_internal_vkp** { *; }
-keep class com.google.android.gms.internal.mlkit_common** { *; }
# Protobuf — R8 pasul 2 (18 dec. 2026): regula largă `-keep class com.google.protobuf.**`
# a fost SCOASĂ. Istoric: o strângere anterioară (doar câmpurile mesajelor) a picat la
# autotestul de pe emulator — ML Kit Image Labeling cădea cu „getClass() on a null object
# reference" — și regula largă a fost pusă înapoi. Între timp etichetarea are regulile ei
# țintite (mai sus, 25 nov.), iar câmpurile mesajelor protobuf-lite rămân păstrate prin
# regula GeneratedMessageLite de mai jos; restul runtime-ului protobuf poate fi redenumit.
# Judecătorul e CI (build + smoke pe emulator, care rulează analiza). Dacă vreo cale cade
# în execuție, urma de stivă arată clasa exactă, iar reparația e un -keep ȚINTIT pe ea —
# NU regula largă înapoi.
# Câmpurile mesajelor protobuf-lite (inclusiv cele din MediaPipe, ex. `platform_`) se citesc
# după nume: fără regula asta FaceLandmarker/Pose/Segmenter cad cu „Field platform_ not found”.
-keepclassmembers class * extends com.google.protobuf.GeneratedMessageLite { <fields>; }
# Flogger (jurnalul folosit de MediaPipe): GoogleLogger.forEnclosingClass() isi cauta
# apelantul in stiva dupa numele claselor flogger. Redenumite, Graph.<clinit> cade cu
# „no caller found on the stack” la primul FaceLandmarker (crash-ul din testul 870).
-keep class com.google.common.flogger.** { *; }
-dontwarn com.google.common.flogger.**
-keepclasseswithmembernames class * {
    native <methods>;
}

# Facturarea Google Play — R8 pasul 3 (18 dec. 2026): regula larga
# `-keep class com.android.billingclient.** { *; }` a fost SCOASA. Motivul ei
# istoric era ca raspunsurile vin deserializate prin reflexie, dar fisierul
# nu consemneaza nicio rupere reala de facturare la strangere: scoaterea de
# proba a celor trei reguli largi (ML Kit, billing, cordova) a fost pusa
# inapoi din precautie, neverificata pe telefon, cu riscul numit pe caile
# ML Kit — nu pe plati. Biblioteca isi trimite singura regulile de consumator
# in AAR (-keepnames pe cele doua ProxyBillingActivity, vezi nota din
# sectiunea „DE FACUT MAI TARZIU” de mai jos), iar in afara regulii largi nu
# exista in fisierul asta nicio alta regula tintita de billing.
# ASTA E CALEA BANILOR: dovada finala nu e CI, ci testul de plata al lui Alin
# pe un build minificat, inainte de orice AAB. Daca o cale de plata cade doar
# in release, urma de stiva arata clasa exacta, iar reparatia e un -keep
# TINTIT pe ea — NU regula larga inapoi.

# ─────────────────────────────────────────────────────────────────────────────
# DE FACUT MAI TARZIU, NU INAINTE DE O LANSARE.
#
# Raportul R8 al unui release real arata ca doar 20% dintre cele 11441 de clase
# ajung redenumite, iar 8961 dintre cele ramase sunt tinute de regulile de mai
# sus. Pragul de calitate Play cere 25%, dar abia din februarie 2027 — nu e o
# piedica la incarcare azi.
#
# `configuration.txt` (din artefactul r8-raport) arata ce trimit bibliotecile
# singure: ML Kit trimite reguli tintite (native <methods>, campurile de
# protobuf, @UsedByReflection), Play Billing isi face singur -keepnames pe cele
# doua ProxyBillingActivity, iar Capacitor acopera deja puntea Cordova. Cele
# trei -keep-uri largi de mai sus par redundante peste ele: ML Kit 7293 de
# clase, billing 271, cordova 96.
#
# Le-am scos o data si le-am pus la loc: schimbarea nu e verificata pe telefon,
# si daca gresesc se rupe exact pe caile ML Kit, numai in release. De reluat
# cand exista timp de testat ca lumea — pe rand, nu toate trei odata, si cu un
# APK minificat pe telefon inainte de orice AAB.
#
# MediaPipe si protobuf nu trimit reguli proprii, iar codul lor nativ cheama inapoi
# in Java pe nume: de aceea in 3.6.2 s-au strans doar la framework, tasks.core si
# campurile mesajelor protobuf (vezi mai sus), nu s-au scos de tot.
# ─────────────────────────────────────────────────────────────────────────────

# Kotlin: metadatele si obiectele companion, folosite tot prin reflexie.
-keep class kotlin.Metadata { *; }
-keepclassmembers class ** { public static ** Companion; }

# Urmele de stiva raman citibile in rapoartele de crash din Play Console.
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,Exceptions
-renamesourcefileattribute SourceFile

# ─────────────────────────────────────────────────────────────────────────────
# CLASE LA CARE SE REFERA CINEVA, DAR CARE NU EXISTA IN PACHET
#
# R8 opreste buildul cand gaseste o referinta catre o clasa absenta — pe drept,
# fiindca de obicei inseamna o dependinta uitata. Aici insa sunt referinte care
# n-au cum sa fie apelate, iar `-keep` nu le rezolva: `-keep` pastreaza ce
# EXISTA, si astea chiar lipsesc din artefact.
#
# Fiecare linie de mai jos vine dintr-o eroare reala de build, nu dintr-o lista
# copiata de undeva:
#
#  - com.google.auto.value.extension.memoized.Memoized — o adnotare AutoValue,
#    procesata la COMPILARE si nepastrata in bytecode. MPImageProperties.hashCode()
#    o poarta ca urma. Nu exista la rulare, la nimeni.
#  - com.google.mediapipe.proto.CalculatorProfileProto / GraphTemplateProto —
#    protobuf-urile de profilare si de sabloane de graf. Nu vin in tasks-vision,
#    si sunt atinse doar de GraphProfiler.getCalculatorProfiles() si
#    Graph.loadBinaryGraphTemplate(), pe care aplicatia asta nu le cheama
#    niciodata: noi folosim doar ImageSegmenter/FaceLandmarker/PoseLandmarker.
#
# Restul (errorprone, javax.annotation, checkerframework) sunt adnotari de
# analiza statica, tot compile-time.
-dontwarn com.google.auto.value.**
-dontwarn com.google.mediapipe.proto.**
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**
-dontwarn org.checkerframework.**

# ONNX Runtime (plugins/FaceEmbedPlugin.kt): clasele JNI se caută după nume.
-keep class ai.onnxruntime.** { *; }
# LiteRT (TensorFlow Lite): codul nativ caută clasele Java după nume (JNI), deci
# redenumirea lor de către R8 oprește analiza la primul model .tflite.
-keep class org.tensorflow.lite.** { *; }
-keep class com.google.ai.edge.litert.** { *; }
-dontwarn org.tensorflow.lite.**

