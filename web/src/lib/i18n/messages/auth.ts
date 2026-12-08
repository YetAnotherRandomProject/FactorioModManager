import type { MessageModule } from '../types.ts';

/** Écran 1 : connexion et setup initial. */
export default {
	fr: {
		login: {
			title: 'Connexion',
			subtitle: 'Administration du serveur « {name} »',
			username: 'Identifiant',
			password: 'Mot de passe',
			submit: 'Se connecter',
			remember: 'Session de 7 jours, prolongée à chaque visite (30 jours au plus).',
			throttle: 'Après plusieurs échecs, chaque nouvel essai est retardé un peu plus.',
			firstStart: 'Premier démarrage ?',
			setupLink: 'Créer le compte propriétaire',
			demoTitle: 'Maquette',
			demoHint: 'Comptes : margaux (propriétaire), theo (administrateur), lucie (modératrice). N’importe quel mot de passe convient ; karim est désactivé.',
			welcome: 'Bienvenue, {name}',
			loggedOut: 'Vous êtes déconnecté.'
		},
		setup: {
			title: 'Premier démarrage',
			subtitle: 'Créez le compte propriétaire de ce serveur',
			intro: 'Aucun compte n’existe encore. Le serveur a écrit un jeton de setup à usage unique dans son journal : il prouve que vous avez accès à la machine.',
			tokenLabel: 'Jeton de setup',
			tokenHint: 'Valable 24 h, utilisable une seule fois.',
			whereTitle: 'Où trouver le jeton ?',
			whereDocker: 'Docker :',
			whereSystemd: 'systemd :',
			whereCli: 'Sans navigateur, la commande suivante crée aussi le compte :',
			accountTitle: 'Compte propriétaire',
			accountHint: 'Le propriétaire gère les comptes et les secrets. Vous pourrez créer d’autres comptes ensuite.',
			username: 'Identifiant',
			password: 'Mot de passe',
			passwordConfirm: 'Confirmer le mot de passe',
			passwordHint: '{min} caractères au minimum. Une phrase de passe est idéale.',
			passwordLength: '{count} / {min} caractères',
			submit: 'Créer le compte et se connecter',
			done: 'Compte propriétaire créé. Bienvenue !',
			alreadyDone: 'Ce serveur a déjà un propriétaire : en production, cette page ne sert plus. La maquette permet de rejouer le setup.',
			replay: 'Simuler un serveur neuf',
			demoToken: 'Jeton de la maquette : {token}',
			backToLogin: 'Retour à la connexion',
			errors: {
				tokenRequired: 'Saisissez le jeton affiché dans le journal.',
				usernameRequired: 'Choisissez un identifiant.',
				usernameInvalid: 'Lettres, chiffres, « - », « _ » et « . » uniquement (3 à 32 caractères).',
				tooShort: 'Le mot de passe doit faire au moins {min} caractères.',
				mismatch: 'Les deux mots de passe ne correspondent pas.'
			}
		}
	},
	en: {
		login: {
			title: 'Sign in',
			subtitle: 'Administration of the “{name}” server',
			username: 'Username',
			password: 'Password',
			submit: 'Sign in',
			remember: '7-day session, extended on each visit (30 days at most).',
			throttle: 'After several failures, each new attempt is delayed a little more.',
			firstStart: 'First start?',
			setupLink: 'Create the owner account',
			demoTitle: 'Mockup',
			demoHint: 'Accounts: margaux (owner), theo (administrator), lucie (moderator). Any password works; karim is disabled.',
			welcome: 'Welcome, {name}',
			loggedOut: 'You are signed out.'
		},
		setup: {
			title: 'First start',
			subtitle: 'Create the owner account of this server',
			intro: 'No account exists yet. The server wrote a one-time setup token to its log: it proves you have access to the machine.',
			tokenLabel: 'Setup token',
			tokenHint: 'Valid for 24 h, single use.',
			whereTitle: 'Where is the token?',
			whereDocker: 'Docker:',
			whereSystemd: 'systemd:',
			whereCli: 'Without a browser, this command also creates the account:',
			accountTitle: 'Owner account',
			accountHint: 'The owner manages accounts and secrets. You can create other accounts afterwards.',
			username: 'Username',
			password: 'Password',
			passwordConfirm: 'Confirm password',
			passwordHint: 'At least {min} characters. A passphrase is ideal.',
			passwordLength: '{count} / {min} characters',
			submit: 'Create the account and sign in',
			done: 'Owner account created. Welcome!',
			alreadyDone: 'This server already has an owner: in production this page is no longer used. The mockup lets you replay the setup.',
			replay: 'Simulate a fresh server',
			demoToken: 'Mockup token: {token}',
			backToLogin: 'Back to sign in',
			errors: {
				tokenRequired: 'Enter the token shown in the log.',
				usernameRequired: 'Choose a username.',
				usernameInvalid: 'Letters, digits, “-”, “_” and “.” only (3 to 32 characters).',
				tooShort: 'The password must be at least {min} characters long.',
				mismatch: 'The two passwords do not match.'
			}
		}
	}
} satisfies MessageModule;
