export type GestureCategory =
  | "Escucha"
  | "Cariño"
  | "Gratitud"
  | "Presencia"
  | "Amabilidad"
  | "Conexión"
  | "Cuidado";

export interface Gesture {
  id: string;
  category: GestureCategory;
  text: string;
}

export const GESTURES: Gesture[] = [
  { id: "escucha-01", category: "Escucha", text: "Pregunta a alguien mayor qué consejo le daría a su yo de tu edad." },
  { id: "escucha-02", category: "Escucha", text: "Llama a alguien y deja que hable sin interrumpir ni mirar el móvil." },
  { id: "escucha-03", category: "Escucha", text: "Pide a un compañero que te cuente cómo está de verdad, y espera la respuesta." },
  { id: "escucha-04", category: "Escucha", text: "Siéntate con un niño o una niña y escucha su historia hasta el final." },
  { id: "escucha-05", category: "Escucha", text: "Pregunta a quien convive contigo qué necesita hoy de ti." },
  { id: "escucha-06", category: "Escucha", text: "Deja que alguien termine su frase, aunque ya sepas lo que va a decir." },
  { id: "escucha-07", category: "Escucha", text: "Pregunta a un vecino o vecina cómo le ha ido la semana." },
  { id: "escucha-08", category: "Escucha", text: "Escucha una canción que le importe a alguien cercano, y pregúntale por qué." },
  { id: "escucha-09", category: "Escucha", text: "Pide perdón a alguien mirándole a los ojos, sin justificar de más." },
  { id: "escucha-10", category: "Escucha", text: "Pregunta a tus padres, abuelos o cuidadores cómo se conocieron." },
  { id: "escucha-11", category: "Escucha", text: "Cuando alguien te hable, guarda el teléfono boca abajo." },

  { id: "carino-01", category: "Cariño", text: "Prepara algo rico y compártelo con alguien sin que te lo haya pedido." },
  { id: "carino-02", category: "Cariño", text: "Escribe una nota breve a alguien y déjala donde la vaya a encontrar." },
  { id: "carino-03", category: "Cariño", text: "Da un abrazo largo, si la otra persona también lo quiere." },
  { id: "carino-04", category: "Cariño", text: "Dile a alguien, en voz alta, una cualidad suya que admires." },
  { id: "carino-05", category: "Cariño", text: "Prepara el desayuno o la merienda de quien vive contigo." },
  { id: "carino-06", category: "Cariño", text: "Envía un mensaje de voz cálido a alguien que echas de menos." },
  { id: "carino-07", category: "Cariño", text: "Acaricia o peina con cuidado a quien te lo permita, sin prisa." },
  { id: "carino-08", category: "Cariño", text: "Recuerda en voz alta un momento bonito que compartisteis." },
  { id: "carino-09", category: "Cariño", text: "Deja una flor, una fruta o un detalle pequeño en la mesa de alguien." },
  { id: "carino-10", category: "Cariño", text: "Pregunta a alguien cómo le gusta que le cuiden, y haz una de esas cosas." },
  { id: "carino-11", category: "Cariño", text: "Acompaña a alguien un rato, aunque no haga falta hablar." },

  { id: "gratitud-01", category: "Gratitud", text: "Da las gracias, con nombre y detalle, a alguien que te ayudó esta semana." },
  { id: "gratitud-02", category: "Gratitud", text: "Agradece a quien limpia, cocina o sostiene un espacio que usas." },
  { id: "gratitud-03", category: "Gratitud", text: "Escribe tres cosas concretas por las que hoy te sientes afortunada o afortunado." },
  { id: "gratitud-04", category: "Gratitud", text: "Agradece a un profesor, jefa, jefe o mentor algo que aprendiste de esa persona." },
  { id: "gratitud-05", category: "Gratitud", text: "Di gracias al comercio de barrio mirando a quien te atiende." },
  { id: "gratitud-06", category: "Gratitud", text: "Reconoce en voz alta el esfuerzo de alguien, aunque el resultado no fuera perfecto." },
  { id: "gratitud-07", category: "Gratitud", text: "Agradece a tu cuerpo algo que hoy te permitió hacer." },
  { id: "gratitud-08", category: "Gratitud", text: "Llama a alguien solo para decirle que te alegras de que exista." },
  { id: "gratitud-09", category: "Gratitud", text: "Deja una reseña amable y concreta a un pequeño negocio que te trató bien." },
  { id: "gratitud-10", category: "Gratitud", text: "Agradece a quien te escuchó cuando lo necesitabas." },
  { id: "gratitud-11", category: "Gratitud", text: "Antes de dormir, nombra a una persona y una razón para darle las gracias." },

  { id: "presencia-01", category: "Presencia", text: "Come una comida sin pantallas y fíjate en el sabor, el olor y la compañía." },
  { id: "presencia-02", category: "Presencia", text: "Camina diez minutos sin auriculares y nombra cinco cosas que ves." },
  { id: "presencia-03", category: "Presencia", text: "Siéntate junto a una ventana y observa el cielo durante un minuto entero." },
  { id: "presencia-04", category: "Presencia", text: "Haz una tarea doméstica despacio, como si fuera lo único importante ahora." },
  { id: "presencia-05", category: "Presencia", text: "Sal a la calle y siente el aire en la cara antes de mirar el móvil." },
  { id: "presencia-06", category: "Presencia", text: "Bebe un vaso de agua con atención, sorbo a sorbo." },
  { id: "presencia-07", category: "Presencia", text: "Quédate en silencio con alguien, sin rellenar el hueco con el teléfono." },
  { id: "presencia-08", category: "Presencia", text: "Observa las manos de alguien mientras habla o trabaja." },
  { id: "presencia-09", category: "Presencia", text: "Apaga las notificaciones durante una conversación cara a cara." },
  { id: "presencia-10", category: "Presencia", text: "Mira a los ojos a quien te atiende y saluda por su nombre si lo sabes." },
  { id: "presencia-11", category: "Presencia", text: "Dedica un minuto a notar cómo está tu cuerpo ahora mismo." },

  { id: "amabilidad-01", category: "Amabilidad", text: "Cede el asiento, la cola o el paso a quien lo necesite más que tú." },
  { id: "amabilidad-02", category: "Amabilidad", text: "Sostén la puerta y espera, sin prisa, a quien viene detrás." },
  { id: "amabilidad-03", category: "Amabilidad", text: "Ofrece ayuda concreta a alguien que carga bolsas, un carrito o un bebé." },
  { id: "amabilidad-04", category: "Amabilidad", text: "Habla con calma a quien se ha equivocado, incluido tú." },
  { id: "amabilidad-05", category: "Amabilidad", text: "Deja pasar a alguien en el tráfico o en el pasillo, y sonríe." },
  { id: "amabilidad-06", category: "Amabilidad", text: "Recoge algo que no es tuyo y déjalo en su sitio." },
  { id: "amabilidad-07", category: "Amabilidad", text: "Elogia en público el trabajo de alguien que suele pasar desapercibido." },
  { id: "amabilidad-08", category: "Amabilidad", text: "Pregunta a una persona nueva si necesita orientación." },
  { id: "amabilidad-09", category: "Amabilidad", text: "Devuelve un objeto prestado, aunque sea pequeño." },
  { id: "amabilidad-10", category: "Amabilidad", text: "Escribe un mensaje amable a alguien con quien tuviste un roce." },
  { id: "amabilidad-11", category: "Amabilidad", text: "Ofrece tu paraguas, tu cargador o tu tiempo, si puedes hacerlo sin resentimiento." },

  { id: "conexion-01", category: "Conexión", text: "Propón un café, un paseo o una llamada sin agenda a alguien cercano." },
  { id: "conexion-02", category: "Conexión", text: "Pregunta a un amigo o amiga qué le ilusiona ahora mismo." },
  { id: "conexion-03", category: "Conexión", text: "Invita a alguien a cocinar o comer juntos esta semana." },
  { id: "conexion-04", category: "Conexión", text: "Comparte una foto impresa, un libro o una canción en mano, no por enlace." },
  { id: "conexion-05", category: "Conexión", text: "Preséntate a alguien de tu edificio o de tu trabajo a quien solo saludas de lejos." },
  { id: "conexion-06", category: "Conexión", text: "Cuéntale a alguien algo verdadero sobre cómo te sientes hoy." },
  { id: "conexion-07", category: "Conexión", text: "Juega un rato con alguien, sin objetivo más que estar juntos." },
  { id: "conexion-08", category: "Conexión", text: "Pregunta a un familiar lejano cómo está, y escucha de verdad." },
  { id: "conexion-09", category: "Conexión", text: "Organiza un encuentro breve, aunque sea de quince minutos." },
  { id: "conexion-10", category: "Conexión", text: "Recuerda el cumpleaños o una fecha importante de alguien y díselo en persona." },
  { id: "conexion-11", category: "Conexión", text: "Pide ayuda a alguien de confianza, y deja que te acompañe." },

  { id: "cuidado-01", category: "Cuidado", text: "Prepara un vaso de agua, una manta o un té para alguien que lo necesita." },
  { id: "cuidado-02", category: "Cuidado", text: "Pregunta a quien está enfermo o cansado qué le aliviaría hoy." },
  { id: "cuidado-03", category: "Cuidado", text: "Haz una compra o un recado por alguien que no puede salir." },
  { id: "cuidado-04", category: "Cuidado", text: "Cuida una planta, un animal o un rincón común con atención." },
  { id: "cuidado-05", category: "Cuidado", text: "Acuéstate un poco antes y trata tu descanso como un gesto de respeto." },
  { id: "cuidado-06", category: "Cuidado", text: "Revisa si alguien a tu alrededor ha comido, bebido o descansado." },
  { id: "cuidado-07", category: "Cuidado", text: "Acompaña a alguien a una cita, al médico o a un trámite si puedes." },
  { id: "cuidado-08", category: "Cuidado", text: "Ordena un espacio compartido para que otra persona lo encuentre amable." },
  { id: "cuidado-09", category: "Cuidado", text: "Pregunta a quien cuida de otros quién le cuida a esa persona." },
  { id: "cuidado-10", category: "Cuidado", text: "Sal a caminar despacio si tu cuerpo te pide movimiento suave." },
  { id: "cuidado-11", category: "Cuidado", text: "Prepara la ropa, la mochila o la comida de mañana para aliviar a alguien, o a ti." },
];

export const FEELING_CHIPS = [
  "Calma",
  "Alegría",
  "Ternura",
  "Gratitud",
  "Alivio",
  "Cercanía",
  "Emoción",
  "Paz",
] as const;
