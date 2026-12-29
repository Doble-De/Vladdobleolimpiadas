# Vladdobleolimiadas — marcador en directo

Web estática para una competición de fin de año con clasificación pública, panel privado de administración, juegos individuales y por equipos, y puntuaciones sincronizadas en tiempo real.

## Arquitectura

- **GitHub Pages** sirve los archivos estáticos (`index.html`, `admin.html`, CSS y JavaScript).
- **Firebase Authentication con Google** permite iniciar sesión en el panel privado con una única cuenta de Google autorizada.
- **Firebase Realtime Database** guarda participantes, equipos, pruebas y resultados. Los navegadores reciben los cambios en tiempo real.
- No necesita servidor propio, Node.js ni proceso de compilación.

## 1. Configuración de Firebase

1. En Firebase Console, abre el proyecto y entra en **Authentication → Método de acceso**.
2. Activa el proveedor **Google** y guarda los cambios. (La aplicación ya está preparada para iniciar sesión con Google; no hace falta activar correo y contraseña.)
3. En **Realtime Database**, crea una base de datos. La URL que has facilitado ya está incorporada en `js/firebase-config.js`: `https://vladdobleolimpiadas-default-rtdb.europe-west1.firebasedatabase.app`.
5. En Firebase Console → **Authentication → Configuración → Dominios autorizados**, añade `localhost` para pruebas locales y `TUUSUARIO.github.io` cuando publiques en GitHub Pages.

## 2. Autorizar tu cuenta de Google como administradora

1. Publica la web o pruébala en `localhost` después de añadir ese dominio a los dominios autorizados.
2. Abre `admin.html` y pulsa **Continuar con Google**. Selecciona la cuenta Gmail que quieres usar como administradora.
3. En el primer acceso, la cuenta se registrará en Firebase Authentication. Como todavía no tendrá el UID autorizado en la configuración, el panel no permitirá entrar. Esto es intencionado.
4. Vuelve a Firebase Console → **Authentication → Usuarios** y copia el **UID** de esa cuenta Google.
5. Pega el UID en `adminUid` dentro de `js/firebase-config.js`.
6. Abre `database.rules.json` y sustituye `REEMPLAZAR_UID_ADMIN` por el mismo UID. Publica esas reglas en Firebase Console → **Realtime Database → Rules**.
7. Sube los cambios de `js/firebase-config.js` a GitHub y vuelve a entrar en `admin.html`. La misma cuenta Google ya tendrá acceso al panel.

**Seguridad:** las reglas permiten que cualquier visitante lea el marcador, pero solo el UID que hayas indicado puede escribir. No publiques reglas que permitan escritura pública. La configuración web de Firebase (incluida la `apiKey`) no es una contraseña; la protección depende de Authentication y de las reglas de Realtime Database.

## 3. Modelo de puntuación de los juegos por equipos

En una prueba individual, los puntos se asignan a una persona. En una prueba por equipos, se introducen los puntos del equipo y **cada integrante recibe esa misma cantidad en la clasificación individual general**. La tarjeta de la prueba muestra la puntuación del equipo. Los equipos se configuran una vez y se pueden reutilizar en varias pruebas.

## 4. Probar localmente

No abras los HTML con `file://`. Sirve la carpeta mediante un servidor estático. Por ejemplo, desde esta carpeta:

```bash
python -m http.server 8000
```

Después abre `http://localhost:8000`. La página pública es `index.html` y el panel es `admin.html`.

## 5. Publicar con GitHub Pages

1. Crea un repositorio en GitHub, por ejemplo `vladdobleolimiadas`.
2. Sube el contenido de esta carpeta a la raíz del repositorio.
3. En el repositorio, abre **Settings → Pages**.
4. En **Build and deployment**, elige **Deploy from a branch**, selecciona `main` y la carpeta `/ (root)`, y guarda.
5. GitHub mostrará la URL pública de la web en esa misma sección.
6. Añade el dominio `TUUSUARIO.github.io` a los dominios autorizados de Firebase Authentication.

## 6. Uso el día de la competición

1. Entra en `admin.html` e inicia sesión con la cuenta Google autorizada.
2. Añade los 13–20 participantes.
3. Crea los equipos y selecciona sus integrantes.
4. Crea las siete pruebas, eligiendo si cada una es individual o por equipos.
5. Selecciona una prueba, el participante/equipo e introduce sus puntos.
6. Abre `index.html` en la televisión o comparte el enlace con tus amigos. La clasificación y los resultados se actualizarán solos.

## Estructura

```text
Vladdobleolimiadas/
├── index.html
├── admin.html
├── styles.css
├── database.rules.json
├── README.md
└── js/
    ├── firebase-config.js
    ├── firebase.js
    ├── utils.js
    ├── public.js
    └── admin.js
```

## Notas de esta primera versión

- Los puntos son números enteros no negativos.
- Si vuelves a guardar la puntuación de una misma persona/equipo en una prueba, se sustituye el valor anterior, no se suma automáticamente.
- Los equipos tienen miembros comunes para todas las pruebas de equipo; si quieres equipos distintos en cada prueba, habría que ampliar el modelo.
- Esta versión no incorpora historial/auditoría de cambios ni recuperación de puntuaciones borradas.
