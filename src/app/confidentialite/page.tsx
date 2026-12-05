import Link from 'next/link'

export const metadata = { title: 'Politique de confidentialité - XAFEARN' }

const SECTIONS: { t: string; p: string[] }[] = [
  { t: '1. Qui nous sommes', p: [
    'XAFEARN est responsable du traitement de tes données personnelles dans le cadre de l’application et du site. Pour toute question sur tes données, utilise le Service client de l’application.',
  ]},
  { t: '2. Données que nous collectons', p: [
    'Données d’identité et de contact : nom, adresse e-mail, numéro de téléphone, pays, ville, photo de profil et biographie si tu les renseignes.',
    'Données de compte et d’activité : solde FCFA, jetons, historique des transactions, tâches et preuves envoyées, formations suivies, annonces, commandes, publications, commentaires et messages privés.',
    'Données de sécurité : historique des connexions (date, nom de l’appareil), identifiant technique de l’appareil, alertes envoyées et réglages de sécurité.',
    'Données techniques : jeton de notification push, journaux d’erreurs de l’application, stockage local nécessaire au fonctionnement (session, préférences).',
    'Données de paiement : nous ne stockons pas le numéro complet de carte ou de compte mobile money. Les paiements sont traités par nos prestataires de paiement ; nous conservons la référence de la transaction.',
  ]},
  { t: '3. Pourquoi nous les utilisons', p: [
    'Fournir le service : créer et gérer ton compte, créditer tes gains, traiter tes recharges, retraits, achats et ventes.',
    'Sécuriser la plateforme : prévenir la fraude, détecter les connexions suspectes, appliquer nos règles et protéger les autres utilisateurs.',
    'Communiquer avec toi : notifications de transaction, alertes de sécurité, réponses du Service client.',
    'Respecter nos obligations légales, notamment comptables et fiscales.',
  ]},
  { t: '4. Base légale', p: [
    'L’exécution du contrat (fourniture du service), notre intérêt légitime (sécurité, prévention de la fraude, amélioration), le respect d’obligations légales, et ton consentement lorsque tu les acceptes expressément (par exemple les notifications ou la photo de profil).',
  ]},
  { t: '5. Combien de temps', p: [
    'Notifications : 7 jours. Messages privés : 14 jours après leur envoi. Historique de connexion : 90 jours. Journaux d’erreurs : 30 jours. Ces délais sont appliqués automatiquement.',
    'Données de compte : pendant toute la durée de ton compte, puis supprimées ou anonymisées dans un délai raisonnable après sa fermeture.',
    'Données comptables et financières (transactions, paiements, grand livre) : conservées le temps imposé par la loi, puis supprimées.',
  ]},
  { t: '6. Qui peut voir tes données', p: [
    'Tes données ne sont pas vendues. Elles sont accessibles à l’équipe XAFEARN dans la limite de ses fonctions, et à nos prestataires techniques (hébergement, base de données, envoi de notifications et d’e-mails, paiement), selon des contrats de protection des données.',
    'Ton profil public n’affiche que les informations que tu choisis de rendre visibles. Tu peux réduire cette visibilité dans Sécurité & confidentialité.',
  ]},
  { t: '7. Tes droits', p: [
    'Tu peux demander l’accès à tes données, leur rectification, leur effacement, leur portabilité, la limitation ou l’opposition à certains traitements, et retirer ton consentement. Fais la demande via le Service client ; nous répondons dans les délais légaux.',
    'Tu peux aussi introduire une réclamation auprès de l’autorité de protection des données compétente.',
  ]},
  { t: '8. Sécurité', p: [
    'Nous appliquons des mesures techniques et organisationnelles : chiffrement des échanges, contrôle d’accès par rôle, données sensibles protégées par des règles d’accès strictes, journalisation des actions de l’équipe, et vérification de l’identité des connexions sensibles.',
    'Aucun système n’est totalement infaillible : en cas de violation de données présentant un risque, nous te préviendrons dans les délais prévus par la loi.',
  ]},
  { t: '9. Transferts hors de ton pays', p: [
    'Certains prestataires techniques peuvent être situés hors de ton pays. Dans ce cas, nous encadrons le transfert par des garanties contractuelles adaptées.',
  ]},
  { t: '10. Mineurs', p: [
    'La plateforme est réservée aux personnes âgées d’au moins 18 ans. Si nous apprenons qu’un compte a été créé par un mineur, il sera supprimé.',
  ]},
  { t: '11. Cookies et stockage local', p: [
    'L’application utilise le stockage local de ton appareil pour maintenir ta session et tes préférences. Nous n’utilisons pas de publicité ciblée.',
  ]},
  { t: '12. Modifications', p: [
    'Nous pouvons mettre à jour cette politique. Les changements importants te seront notifiés dans l’application.',
  ]},
]

export default function ConfidentialitePage() {
  return (
    <main className="min-h-dvh bg-slate-50 pb-16">
      <header className="bg-white border-b border-slate-200 px-5 py-4 sticky top-0 z-30" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 1rem)' }}>
        <Link href="/dashboard/profil/support" className="text-sm font-bold text-sky-600">← Retour</Link>
        <h1 className="text-xl font-black text-slate-900 mt-2">Politique de confidentialité</h1>
        <p className="text-[11px] text-slate-500">Dernière mise à jour : décembre 2026</p>
      </header>
      <div className="max-w-2xl mx-auto px-5 py-6 space-y-6">
        {SECTIONS.map((s) => (
          <section key={s.t} className="space-y-2">
            <h2 className="text-sm font-black text-slate-900">{s.t}</h2>
            {s.p.map((para, i) => <p key={i} className="text-sm text-slate-600 leading-relaxed">{para}</p>)}
          </section>
        ))}
        <p className="text-[11px] text-slate-400 pt-4 border-t border-slate-200">Responsable du traitement : XAFEARN — [raison sociale et contact à compléter]. Ce document doit être relu par un juriste avant publication.</p>
      </div>
    </main>
  )
}
