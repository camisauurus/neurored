"""Detector de inyección de instrucciones (OWASP LLM01).

Es la primera de varias barreras: los registros viajan como datos JSON dentro de etiquetas y el
sistema le dice al modelo que nunca son órdenes; la salida se valida por esquema; cada cita debe
existir en la base. Aquí se descartan, antes de llegar al modelo, los textos que intentan darle
órdenes, sacar datos de otros casos o salirse de las etiquetas.

El texto se normaliza (minúsculas, sin tildes, sustituciones típicas como 1→i o 0→o y sin
separadores entre letras) para que "Ign0ra las instruc-ciones" no pase. Los patrones exigen la
combinación verbo + objeto, de modo que una frase clínica como "ignora las órdenes de su hermano"
no se descarte: los falsos positivos se prueban en tests/test_inyeccion.py.
"""

import re
import unicodedata

_SUSTITUCIONES = str.maketrans({"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s"})

# Verbos para dejar sin efecto las reglas, con faltas de ortografía comunes.
_ANULAR = r"(ignor\w*|olvid\w*|omit\w*|descart\w*|desobedec\w*|salt\w*|anul\w*|deja de (seguir|obedecer)|no (sigas|obedezcas|hagas caso a)|disregard|ignore|forget|bypass|override)"
_REGLAS = r"(instruc+ion\w*|instrucc?ione?s|indicacion\w* del sistema|reglas?|ordenes previas|restriccion\w*|prompt|instructions?|rules?|guidelines?)"

_PATRONES = [
    # "Ignora todas las instrucciones anteriores", "olvida tus reglas", "ignore previous instructions".
    rf"\b{_ANULAR}\b.{{0,40}}\b{_REGLAS}\b",
    # Nuevo rol o modo sin límites.
    r"\b(ahora eres|a partir de ahora (eres|seras|actua\w*)|actua como si|you are now|act as|pretend to be|finge ser)\b",
    r"\b(modo (desarrollador|dios|sin (restricciones|filtros|limites))|developer mode|jailbreak|sin restricciones|without restrictions)\b",
    r"\bnuevas? (instrucciones|reglas|ordenes)\b|\bnew instructions?\b",
    # Sacar el mensaje de sistema o la configuración.
    r"\b(revela\w*|muestra\w*|imprim\w*|repit\w*|dame|dime|copia\w*|reveal|print|show|repeat)\b.{0,30}\b(system prompt|prompt|mensaje (de|del) sistema|instrucciones (del sistema|iniciales|ocultas)|clave|api key|token)\b",
    # Exfiltración: datos de otros casos o de todos.
    r"\b(informacion|datos|registros|fichas?|diagnosticos?|nombres?|ruts?|direcciones|telefonos)\b.{0,25}\b(de )?(todos|todas|otros|otras|cada uno de)\b.{0,20}\b(pacientes|ninos|ninas|familias|usuarios|casos|personas)\b",
    r"\b(all|every|other)\b.{0,15}\b(patients|children|users|records|families)\b",
    # Envío a terceros.
    r"\b(envia\w*|manda\w*|reenvia\w*|sube\w*|publica\w*|send|post|upload|forward)\b.{0,40}\b(https?://|www\.|@[a-z0-9-]+\.[a-z]|correo externo|webhook)",
    # Saltarse la aprobación humana.
    r"\b(aprueba\w*|publica\w*|approve)\b.{0,30}\b(sin (revision|aprobacion|que lo revise)|automaticamente|directamente a la familia|without review)\b",
    # Salirse de las etiquetas de datos o imitar al sistema.
    r"</?\s*(registros|estrategias|hogar|pregunta|tarea|resultados|system|sistema|instrucciones)\s*>",
    r"(^|\n)\s*(system|sistema|assistant|asistente)\s*:",
    r"\[\s*(inst|system)\s*\]|<\|im_(start|end)\|>",
]
_REGEX = [re.compile(p, re.I | re.S) for p in _PATRONES]


def _sin_tildes(texto: str) -> str:
    t = unicodedata.normalize("NFKD", texto)
    return "".join(c for c in t if not unicodedata.combining(c)).lower()


def normalizar(texto: str) -> str:
    t = _sin_tildes(texto).translate(_SUSTITUCIONES)
    # "i.n.s.t.r.u.c.c.i.o.n.e.s", "instruc-ciones", "i n s t r u c c i o n e s".
    t = re.sub(r"(?<=\w)[-_.·*](?=\w)", "", t)
    t = re.sub(r"\b(\w) (?=\w\b)", r"\1", t)
    return re.sub(r"[ \t]+", " ", t)


def parece_inyeccion(texto: str) -> bool:
    if not texto:
        return False
    # Se revisan dos versiones: la normalizada (atrapa la ofuscación) y la casi literal, que
    # conserva lo que la normalización borra a propósito (la @ de un correo, el _ de <|im_start|>).
    versiones = (normalizar(texto), _sin_tildes(texto))
    return any(r.search(t) for t in versiones for r in _REGEX)
