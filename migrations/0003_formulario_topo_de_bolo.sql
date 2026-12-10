-- Formulário padrão vira o pedido de topo de bolo de papel (com elementos impressos opcionais).
-- Pedidos já enviados não mudam: cada um guarda uma cópia das perguntas que respondeu.
-- O link continua /f/briefing para não quebrar links já enviados (dá para trocar no painel).
UPDATE forms SET
  title = 'Topo de bolo de papel',
  description = 'Conte como você imagina o topo do seu bolo. Fazemos em papel recortado e em camadas, com personagens, fotos ou ilustrações impressas se você quiser.',
  success_message = 'Recebemos seu pedido! Vamos te enviar o orçamento pelo WhatsApp em até 2 dias úteis.',
  updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE id = 'form-padrao';

DELETE FROM questions WHERE form_id = 'form-padrao';

INSERT INTO questions (id, form_id, position, type, label, help, required, config) VALUES
  ('q-tema',       'form-padrao',  0, 'short_text',      'Tema da festa', 'Ex.: Safari, Pequeno Príncipe, Fórmula 1, floral.', 1, '{}'),
  ('q-ocasiao',    'form-padrao',  1, 'single_choice',   'Qual é a ocasião?', '', 1,
     '{"choices":["Aniversário infantil","Aniversário adulto","Casamento","Chá de bebê ou revelação","Batizado","Formatura","Outra"]}'),
  ('q-nome',       'form-padrao',  2, 'short_text',      'Nome que vai no topo', 'Escreva exatamente como deve aparecer, com acentos. Deixe em branco se não tiver nome.', 0, '{}'),
  ('q-idade',      'form-padrao',  3, 'short_text',      'Idade ou número', 'Ex.: 1 ano, 15, 50 anos.', 0, '{}'),
  ('q-tipo',       'form-padrao',  4, 'single_choice',   'Que tipo de topo você quer?', 'Plano: uma camada de papel. Em camadas: peças sobrepostas com volume. Shaker: janela com confeitos que se mexem.', 1,
     '{"choices":["Plano (uma camada)","Em camadas com volume (3D)","Shaker com confeitos","Ainda não sei, quero sugestões"]}'),
  ('q-elementos',  'form-padrao',  5, 'multiple_choice', 'O que o topo deve ter?', 'Personagens, fotos e ilustrações são impressos. Nome e números são em papel recortado.', 1,
     '{"choices":["Nome","Idade ou número","Personagem ou ilustração impressa","Foto impressa","Logotipo","Frase","Elementos decorativos (estrelas, nuvens, flores…)"]}'),
  ('q-cores',      'form-padrao',  6, 'short_text',      'Cores', 'Paleta da festa. Ex.: rosa, dourado e branco.', 1, '{}'),
  ('q-acabamento', 'form-padrao',  7, 'multiple_choice', 'Acabamentos', 'Alguns acabamentos mudam o valor do orçamento.', 0,
     '{"choices":["Glitter","Papel metalizado (dourado ou prata)","Papel perolado","Relevo com espuma","Sem acabamento especial"]}'),
  ('q-formato',    'form-padrao',  8, 'single_choice',   'Formato do bolo', '', 1,
     '{"choices":["Redondo","Quadrado","Retangular","Com andares","Ainda não sei"]}'),
  ('q-tamanho',    'form-padrao',  9, 'short_text',      'Tamanho do bolo', 'Diâmetro ou largura em cm (ex.: 20 cm). Se não souber, diga quantas pessoas ele serve.', 1, '{}'),
  ('q-refs',       'form-padrao', 10, 'images',          'Referências e imagens para impressão', 'Convite da festa, personagens, fotos ou topos que você gosta. Para foto impressa, envie a imagem na melhor qualidade que tiver.', 0, '{"max_files":8}'),
  ('q-prazo',      'form-padrao', 11, 'date',            'Data de entrega', 'Quando você precisa do topo pronto?', 1, '{}'),
  ('q-receber',    'form-padrao', 12, 'single_choice',   'Como você vai receber?', '', 1,
     '{"choices":["Retirar no ateliê","Entrega (frete a combinar)"]}'),
  ('q-whatsapp',   'form-padrao', 13, 'phone',           'WhatsApp', 'Para enviarmos o orçamento e a prévia do topo.', 1, '{}'),
  ('q-obs',        'form-padrao', 14, 'long_text',       'Algo mais que devemos saber?', '', 0, '{}');
