# Notifications push XAFEARN — mise en route (≈ 15 min)

Comment ça marche : une notification est créée dans Supabase (nouveau message, retrait validé, gain de coffre…)
→ Supabase appelle le site (webhook) → le site envoie la notification à Firebase → ton téléphone l'affiche.

## 1. Firebase (gratuit)
1. https://console.firebase.google.com → **Ajouter un projet** (ex. `xafearn`, Analytics inutile).
2. Dans le projet : **Ajouter une application → Android**. Nom du package : `com.xafearn.app`. Télécharge `google-services.json`.
3. Donne ce fichier à l'app, **au choix** :
   - le copier dans `android/app/google-services.json` puis le pousser sur GitHub ; ou
   - secret GitHub `GOOGLE_SERVICES_JSON` (dépôt → Settings → Secrets → Actions) contenant le fichier encodé :
     `base64 -w0 google-services.json` (dans Termux).
4. Firebase → ⚙️ **Paramètres du projet → Comptes de service → Générer une nouvelle clé privée** : un fichier JSON est téléchargé (garde-le secret, ne le mets jamais dans GitHub).

## 2. Vercel (le site)
Settings → Environment Variables, puis **Redeploy** :
| Nom | Valeur |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | tout le contenu du JSON de l'étape 1.4 |
| `WEBHOOK_SECRET` | un mot de passe long (déjà utilisé par le webhook des messages) |
| `SUPABASE_SECRET_KEY` | déjà présent |

## 3. Supabase
1. **SQL Editor** : exécuter `supabase/02_notifications_push.sql`.
2. **Database → Webhooks** (2 webhooks, méthode POST, en-tête `Authorization: Bearer <WEBHOOK_SECRET>`) :
   - table `messages`, événement INSERT → `https://TON-SITE/api/webhook-message` (probablement déjà créé)
   - table `notifications`, événement INSERT → `https://TON-SITE/api/push/notification`

## 4. Pousser le code
- **Site** (`xafearn`) : appliquer `xafearn-site-push.patch`, commit, push (Vercel redéploie seul).
- **App** (`xafearn-app`) : appliquer `xafearn-phase3-app.patch`, commit, push → le build APK se lance.

> ℹ️ Tant que `google-services.json` n'est pas fourni (étape 1.3), le build désactive automatiquement les notifications
> push : l'app fonctionne normalement, simplement sans notifications. Une fois le fichier ajouté, relance le build.

## 5. Tester
1. Installe le nouvel APK, connecte-toi, **accepte** la demande d'autorisation des notifications.
2. Supabase → Table Editor → `notifications` → *Insert row* avec ton `user_id`, un titre et un message.
   Ferme l'app : la notification doit arriver en quelques secondes.
3. Envoie-toi un message depuis un autre compte : notification « 💬 Nom ».

Ça ne marche pas ? Regarde dans Vercel → Logs (`/api/push/notification`) et vérifie que la table `device_tokens`
contient une ligne pour ton compte (sinon : permission refusée ou `google-services.json` absent du build).

## 6. Sécurité — à faire
- **Faire tourner les clés VAPID** : l'ancienne clé privée était écrite dans `send-push/route.ts` sur un dépôt public.
  `npx web-push generate-vapid-keys` → mettre `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` dans Vercel, remplacer la clé publique dans
  `src/hooks/usePushNotifications.ts`, puis supprimer les valeurs de secours dans `src/lib/push-server.ts`.
  (Les navigateurs abonnés devront accepter de nouveau les notifications.)
- La route `/api/send-push` n'est plus publique : elle exige maintenant `WEBHOOK_SECRET`.
- Comme chaque ligne de `notifications` devient une notification, vérifie dans Supabase (policies de la table) que les utilisateurs ne peuvent pas
  écrire des notifications pour **n'importe quel autre** compte.

---

## Option B — envoyer les push directement depuis Supabase (sans le site)

Si la route `/api/push/notification` du site ne fonctionne pas, la fonction `supabase/functions/push-notification` fait le même travail
(Supabase → Firebase → téléphone) sans dépendre de Vercel.

1. Installer la CLI Supabase, puis dans le dépôt : `supabase functions deploy push-notification --no-verify-jwt`
2. Supabase → Edge Functions → Secrets : `FIREBASE_SERVICE_ACCOUNT` (contenu du JSON Firebase) et `WEBHOOK_SECRET`.
3. Supabase → Database → Webhooks : table `notifications`, événement INSERT, méthode POST,
   URL `https://<ref-du-projet>.supabase.co/functions/v1/push-notification`, en-tête `Authorization: Bearer <WEBHOOK_SECRET>`.
4. **Supprimer l'autre webhook** sur `notifications` (celui qui pointe vers le site) pour ne pas recevoir chaque notification en double.

## Ce qui crée une notification (donc un push)
Exécuter `supabase/15_machines_minage.sql` et `supabase/16_notifications_app.sql` : minage terminé, récolte automatique, machine louée / expirée,
retrait payé ou rejeté, preuve validée ou rejetée, campagne validée ou rejetée, nouvel abonné, bonus de parrainage, Premium activé.
Les minages terminés et machines expirées sont détectés chaque minute par une tâche pg_cron (extension à activer dans Supabase → Database → Extensions).

## Tester
Dans l'app : Notifications → carte « Notifications push » → **Tester**. Le message dit combien de téléphones sont enregistrés.
0 téléphone = permission refusée, ou APK construit sans `google-services.json`.
