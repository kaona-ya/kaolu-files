# Sécurité

## Signaler une faille

Écrivez à **contact@lucasmoreau.fr**, avec « Kaolu Files — sécurité » dans l'objet. Merci de ne pas ouvrir d'issue publique pour une faille.

Pour que je puisse la reproduire, indiquez :
- la version de Kaolu Files et la plateforme (Windows, macOS, Linux, iOS, Android ou extension de navigateur) ;
- les étapes, et ce qu'un attaquant obtient ;
- si possible, une preuve de concept.

Je réponds sous 7 jours. Je vous dis ce que je corrige et quand, et je vous cite dans les notes de version si vous le souhaitez.

## Versions suivies

Seule la dernière version publiée reçoit des correctifs. Sur ordinateur, Kaolu Files se met à jour tout seul : le manifeste de mise à jour est signé (Ed25519) et la clé publique est intégrée à l'application.

## Ce que l'explorateur de fichiers peut atteindre

Sur ordinateur, la page ne peut lister et ouvrir que des fichiers sous ces racines : le dossier personnel, les dossiers connus (Documents, Images, Musique…), les dossiers ajoutés par la boîte de dialogue du système et les lecteurs autorisés. Un lecteur est autorisé une fois, dans une boîte de dialogue native à laquelle la page ne peut pas répondre, et ce choix reste sur l'ordinateur (`library-drives.json` dans les données de l'application ; supprimez le fichier pour qu'on vous redemande). La mise à la corbeille et la réécriture de fichiers sont confirmées dans une boîte de dialogue native qui nomme les dossiers concernés.

## Partage sur le réseau local

Aucun fichier partagé ne passe par un serveur du développeur, et aucun lien ne porte son nom de domaine.

- **À proximité (entre deux copies de l'application).** Par défaut, le réglage est sur « Personne » et l'ordinateur reste invisible. Avec un autre choix, il n'est visible que pendant que la page Envoyer est ouverte, et jusqu'à dix minutes après. Les deux appareils s'associent avec un code, puis l'échange est chiffré.
- **QR code.** Le fichier est servi par l'ordinateur lui-même, sur son adresse locale, au même sous-réseau seulement. Le lien contient un code aléatoire de 128 bits et s'arrête après 25 minutes ou 3 téléchargements ; un seul lien existe à la fois. Il s'arrête aussi dès que la liste des fichiers change, que le fichier partagé est modifié (plusieurs fichiers partent dans une copie zip) ou que l'ordinateur se met en veille ; un téléchargement commencé à temps peut finir, pendant 30 minutes au plus. **Ce lien n'est pas chiffré** (HTTP), car un navigateur refuse un certificat fait pour une adresse locale : quelqu'un qui surveille le même réseau pourrait lire le fichier pendant l'envoi, ou le remplacer. À garder pour un réseau de confiance.
- **Dossiers cloud.** L'application copie les fichiers dans le dossier que le service de votre choix a créé sur l'ordinateur. Elle ne se connecte à aucun compte.

## Clic droit et Drop Shelf

Le menu du clic droit s'écrit dans les réglages de l'utilisateur seulement (`HKEY_CURRENT_USER` sous Windows, `~/Library/Services` sous macOS), sans droits d'administrateur ; il se coupe dans les réglages, ce qui le retire, et la désinstallation sous Windows le retire aussi. La petite fenêtre Drop Shelf ne reçoit que des noms, des tailles et des identifiants : elle n'a pas accès aux chemins des fichiers.

---

# Security

To report a vulnerability, email **contact@lucasmoreau.fr** with "Kaolu Files — security" in the subject. Please do not open a public issue. Include the version, the platform, the steps and the impact. You will get an answer within 7 days. Only the latest release is supported.

On desktop, the page can only reach files under the home folder, the known folders, folders picked in the system dialog and drives you allowed in a native dialog. Moving files to the Recycle Bin and rewriting them is confirmed in a native dialog.

Shared files never go through a server run by the developer. Nearby sharing is off by default ("Nobody"); otherwise the computer is visible only while the Send page is open and up to ten minutes after. It pairs with a code and the transfer is encrypted. The QR code link is served by the computer itself to its own subnet, with a random 128-bit code, for 25 minutes or 3 downloads. It also stops as soon as the list of files changes, the shared file is modified (several files travel as a zip copy) or the computer goes to sleep; a download started in time may finish, for 30 minutes at most. **That link is not encrypted** (HTTP): someone watching the same network could read the file on its way, or replace it. Keep it for a network you trust. Cloud folders are plain copies into a folder already on the computer; the app signs in to no account.

The right-click menu is written in the user's own settings only, without administrator rights, and is removed when it is switched off; uninstalling on Windows removes it too. The Drop Shelf window receives names, sizes and identifiers, not file paths.
