import Link from 'next/link'

export const metadata = { title: 'Conditions d’utilisation - XAFEARN' }

const SECTIONS: { t: string; p: string[] }[] = [
  { t: '1. Objet', p: [
    'Les présentes conditions encadrent l’utilisation de l’application et du site XAFEARN (« la plateforme »). En créant un compte ou en utilisant la plateforme, tu acceptes ces conditions.',
    'La plateforme réunit des formations, des tâches rémunérées, un espace de minage de jetons, un marché de vente d’actifs numériques et un service client.',
  ]},
  { t: '2. Conditions d’accès', p: [
    'Tu dois avoir au moins 18 ans, ou l’accord de ton représentant légal, et fournir des informations exactes (nom, adresse e-mail, numéro de téléphone).',
    'Un seul compte par personne. Tu es responsable de la confidentialité de tes identifiants et de toute activité faite depuis ton compte. Signale-nous immédiatement toute utilisation non autorisée.',
  ]},
  { t: '3. Jetons, solde et conversions', p: [
    'Le solde FCFA est un crédit interne à la plateforme. Les jetons sont une monnaie interne : ils s’achètent avec le solde, se convertissent en solde FCFA selon le taux affiché, et débloquent des services (formations, machines, etc.).',
    'Les taux, les frais et les conditions peuvent être modifiés. Les opérations déjà réalisées ne sont pas remises en cause par une modification future.',
    'Aucun gain n’est garanti. Les montants gagnés dépendent de ton activité, des validations de l’équipe et des conditions en vigueur.',
  ]},
  { t: '4. Recharges et retraits', p: [
    'Les recharges par mobile money ou par SoleasPay sont vérifiées par l’équipe avant d’être créditées. Une recharge ne peut être créditée qu’une seule fois.',
    'Les demandes de retrait sont traitées après vérification. Nous pouvons demander un justificatif, suspendre une demande en cas de doute, ou la refuser si elle ne respecte pas ces conditions.',
  ]},
  { t: '5. Tâches et preuves', p: [
    'Les preuves doivent être authentiques et correspondre à la tâche demandée. Les preuves fausses, recyclées ou obtenues par des moyens déloyaux sont refusées et peuvent entraîner la suspension du compte.',
  ]},
  { t: '6. Marché, formations et affiliation', p: [
    'Les annonces du marché (sites, applications, groupes et chaînes) doivent être licites et décrites fidèlement. Les paiements entre acheteurs et vendeurs sont bloqués jusqu’à confirmation de la réception ou jusqu’au délai prévu. Un litige peut être ouvert pendant ce délai.',
    'Les formations publiées doivent être originales ou détenir les droits nécessaires. Les commissions de la plateforme sont indiquées au moment de la vente.',
    'Le programme d’affiliation permet de toucher un pourcentage sur les ventes faites via ton lien. Les liens trompeurs, l’auto-parrainage et les faux comptes sont interdits.',
  ]},
  { t: '7. Comportements interdits', p: [
    'Il est interdit de : frauder, usurper une identité, créer des comptes multiples, contourner les paiements ou la plateforme, publier des contenus illicites, haineux, violents ou sexuels, harceler, diffuser des virus, tenter d’accéder aux données d’autrui, ou automatiser l’usage de l’application.',
  ]},
  { t: '8. Sanctions', p: [
    'En cas de manquement, nous pouvons retirer un contenu, suspendre temporairement ou définitivement le compte, geler des fonds en cas de fraude présumée, et signaler les faits aux autorités compétentes lorsque la loi l’exige.',
  ]},
  { t: '9. Service client et réclamations', p: [
    'Pour toute question, demande ou contestation, utilise le Service client de l’application. Nous nous efforçons de répondre sous 24 à 48 h ouvrées.',
  ]},
  { t: '10. Responsabilité', p: [
    'La plateforme est fournie « en l’état ». Nous mettons en œuvre des moyens raisonnables pour assurer sa disponibilité, sans garantir un fonctionnement ininterrompu. Notre responsabilité est limitée aux dommages directs et prouvés, dans la limite des sommes effectivement versées sur ton compte au cours des 3 derniers mois.',
  ]},
  { t: '11. Propriété intellectuelle', p: [
    'La marque, le logo, les textes et le code de XAFEARN sont protégés. Tu peux utiliser la plateforme pour ton usage personnel uniquement.',
  ]},
  { t: '12. Modifications et résiliation', p: [
    'Nous pouvons modifier ces conditions ; tu seras informé dans l’application. Tu peux fermer ton compte à tout moment depuis le Service client. Les obligations légales de conservation restent applicables.',
  ]},
  { t: '13. Droit applicable', p: [
    'Les présentes conditions sont régies par le droit applicable au siège de l’éditeur. Les litiges sont portés devant les juridictions compétentes, après une tentative de règlement amiable via le Service client.',
  ]},
]

export default function ConditionsPage() {
  return (
    <main className="min-h-dvh bg-slate-50 pb-16">
      <header className="bg-white border-b border-slate-200 px-5 py-4 sticky top-0 z-30" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 1rem)' }}>
        <Link href="/dashboard/profil/support" className="text-sm font-bold text-sky-600">← Retour</Link>
        <h1 className="text-xl font-black text-slate-900 mt-2">Conditions d’utilisation</h1>
        <p className="text-[11px] text-slate-500">Dernière mise à jour : décembre 2026</p>
      </header>
      <div className="max-w-2xl mx-auto px-5 py-6 space-y-6">
        {SECTIONS.map((s) => (
          <section key={s.t} className="space-y-2">
            <h2 className="text-sm font-black text-slate-900">{s.t}</h2>
            {s.p.map((para, i) => <p key={i} className="text-sm text-slate-600 leading-relaxed">{para}</p>)}
          </section>
        ))}
        <p className="text-[11px] text-slate-400 pt-4 border-t border-slate-200">Éditeur : XAFEARN — [raison sociale, siège et immatriculation à compléter]. Ce document doit être relu par un juriste avant publication.</p>
      </div>
    </main>
  )
}
