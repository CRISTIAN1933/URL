import fetch from 'node-fetch';
import puppeteer from 'puppeteer';

export default async function handler(req, res) {
  const { url } = req.query;

  if (!url) {
    return res.status(400).json({ status: 'ERROR', message: 'Falta el parámetro URL' });
  }

  // Validar que la URL sea válida
  try {
    new URL(url); // Si la URL no es válida, lanzará un error
  } catch (error) {
    return res.status(400).json({ status: 'ERROR', message: 'URL no válida' });
  }

  // Inicializar Puppeteer
  let browser;
  try {
    browser = await puppeteer.launch({ 
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']  // Agregar configuraciones para mayor compatibilidad
    });
    const page = await browser.newPage();

    // Configurar un User-Agent para simular un navegador real
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36');

    // Deshabilitar JavaScript para acelerar el proceso
    await page.setJavaScriptEnabled(false);

    // Interceptar las solicitudes de red
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      // Filtrar solo las solicitudes necesarias: m3u8 o archivos de video
      if (request.resourceType() === 'xhr' || request.resourceType() === 'document') {
        request.continue();
      } else if (request.resourceType() === 'other' || request.url().endsWith('.m3u8')) {
        request.continue(); // Continuar con las solicitudes de archivos m3u8
      } else {
        request.abort(); // Abortamos las demás solicitudes
      }
    });

    // Guardar todas las URLs de las peticiones de red
    const requestedUrls = [];

    // Capturar las solicitudes de red
    page.on('request', (request) => {
      if (request.url().endsWith('.m3u8')) { // Aquí capturamos todas las URLs .m3u8
        requestedUrls.push(request.url());
      }
    });

    // Visitar la URL proporcionada con más tiempo de espera
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 }); // Timeout de 60 segundos

    // Esperar a que el elemento <body> esté cargado, también con más tiempo de espera
    await page.waitForSelector('body', { timeout: 60000 }); // Timeout de 60 segundos

    // Obtener el estado de la página después de la carga
    const response = await page.waitForResponse((response) => response.status() === 200);

    if (response.ok()) {
      console.log(`${url} está activa (Status: ${response.status()})`);

      // Devolver la lista de URLs de las peticiones de red, incluyendo las URLs .m3u8
      return res.status(200).json({
        status: 'OK',
        code: response.status(),
        requestedUrls,  // Las URLs de las solicitudes de red m3u8
      });
    } else {
      console.log(`${url} respondió con error (Status: ${response.status()})`);
      return res.status(response.status()).json({ status: 'FAIL', code: response.status() });
    }

  } catch (error) {
    console.error(`Error al verificar ${url}:`, error.message);
    return res.status(500).json({ status: 'ERROR', message: error.message });
  } finally {
    if (browser) {
      await browser.close(); // Asegurarse de cerrar el navegador después de la prueba
    }
  }
}
