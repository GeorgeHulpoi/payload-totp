import type { CustomTranslationsObject } from "./types.js";

export const ca: CustomTranslationsObject = {
    totpPlugin: {
        authApp: 'Aplicació d\'autenticació',
        configured: 'Configurat',
        errors: {
            alreadySet: 'Ja tens TOTP configurat.',
        },
        fieldDescription:
            'Utilitza una aplicació d\'autenticació o una extensió del navegador per obtenir codis d\'autenticació de dos factors quan se\'t demani.',
        removeFromUser: {
            description:
                'A {{user}} ja no se li demanarà cap codi i haurà de tornar a configurar la seva aplicació d\'autenticació per utilitzar l\'autenticació de dos factors.',
            title: 'Eliminar l\'autenticació de dos factors',
        },
        setup: {
            addCodeManually: 'Afegir codi manualment',
            button: 'Configurar',
            description:
                'Necessitaràs una aplicació d\'autenticació de dos factors com <a href="https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2" target="_blank" rel="nofollow noopener noreferrer">Google Authenticator</a> per completar aquest procés. Després d\'instal·lar-ne una, escaneja el codi QR següent amb la teva aplicació.',
            enterCode:
                'Introdueix el codi d\'autenticació de {digits} xifres generat per la teva aplicació:',
            incorrectCode: 'Codi incorrecte. Si aquest error es repeteix, torna a escanejar el codi QR.',
            title: 'Configurar l\'autenticació de dos factors',
        },
        verify: {
            title: 'Verificació',
        },
    },
}; 