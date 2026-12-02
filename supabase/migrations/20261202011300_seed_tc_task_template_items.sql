-- Idempotent, non-destructive seed of realistic Florida TC task templates and items.
-- Adds missing templates/items for each organization without deleting or overwriting existing user data.

DO $$
DECLARE
    org_rec RECORD;
    tpl_id uuid;
BEGIN
    FOR org_rec IN SELECT id FROM public.organizations LOOP

        -- 1. General Buyer Tasks (ensure it exists and has core tasks)
        SELECT id INTO tpl_id
        FROM public.task_templates
        WHERE org_id = org_rec.id AND name = 'General Buyer Tasks'
        LIMIT 1;

        IF tpl_id IS NULL THEN
            INSERT INTO public.task_templates (org_id, name, description, transaction_side)
            VALUES (org_rec.id, 'General Buyer Tasks', 'Checklist estándar para expedientes de compra en Florida', 'BUYER')
            RETURNING id INTO tpl_id;
        END IF;

        INSERT INTO public.task_template_items (template_id, title, description, category, priority)
        SELECT tpl_id, v.title, v.description, v.category, v.priority
        FROM (VALUES
            ('Enviar correo de bienvenida Under Contract y fechas clave', 'Presentación a Buyer, Agentes, Lender y Title Company', 'GENERAL', 'HIGH'),
            ('Confirmar recepción de Initial Escrow Deposit (EMD)', 'Solicitar Escrow Letter / recibo dentro de los días del contrato', 'ESCROW', 'HIGH'),
            ('Solicitar Seller Property Disclosure (SPD) y Lead-Based Paint', 'Verificar si la propiedad fue construida antes de 1978', 'GENERAL', 'HIGH'),
            ('Coordinar Home Inspection & 4-Point / Wind Mitigation', 'Agendar dentro del período de inspección FR/BAR Sec. 12(a)', 'INSPECTION', 'HIGH'),
            ('Revisar reporte de inspección y negociar reparaciones/créditos', 'Confirmar adenda firmada antes del vencimiento de inspección', 'INSPECTION', 'HIGH'),
            ('Ordenar seguro de propiedad (Homeowners Insurance Binder)', 'Enviar cotización y binder al Lender y Title Company', 'INSURANCE', 'MEDIUM'),
            ('Verificar Title Commitment y Municipal Lien Search', 'Confirmar que no existan gravámenes o permisos abiertos', 'TITLE', 'MEDIUM'),
            ('Coordinar Final Walk-Through y logística de cierre', 'Confirmar hora, lugar, ID vigente y verificación telefónica de wire', 'CLOSING', 'HIGH')
        ) AS v(title, description, category, priority)
        WHERE NOT EXISTS (
            SELECT 1 FROM public.task_template_items i
            WHERE i.template_id = tpl_id AND lower(i.title) = lower(v.title)
        );

        -- 2. Standard Listing (Seller) Checklist
        SELECT id INTO tpl_id
        FROM public.task_templates
        WHERE org_id = org_rec.id AND name = 'Standard Listing (Seller) Checklist'
        LIMIT 1;

        IF tpl_id IS NULL THEN
            INSERT INTO public.task_templates (org_id, name, description, transaction_side)
            VALUES (org_rec.id, 'Standard Listing (Seller) Checklist', 'Checklist estándar para representación de vendedor (Listing Side)', 'LISTING')
            RETURNING id INTO tpl_id;
        END IF;

        INSERT INTO public.task_template_items (template_id, title, description, category, priority)
        SELECT tpl_id, v.title, v.description, v.category, v.priority
        FROM (VALUES
            ('Actualizar estado en MLS a Pending / Under Contract', 'Adjuntar contrato ejecutado en el sistema de brokerage', 'GENERAL', 'HIGH'),
            ('Enviar Seller Property Disclosure y documentos HOA/Condo al comprador', 'Cumplir entrega temprana según contrato', 'GENERAL', 'HIGH'),
            ('Verificar depósito de EMD en Escrow por parte del comprador', 'Confirmar receipt con Escrow Agent', 'ESCROW', 'HIGH'),
            ('Coordinar acceso para Home Inspection y Appraisal', 'Confirmar disponibilidad con el vendedor', 'INSPECTION', 'MEDIUM'),
            ('Enviar Payoff Statement / Estoppel al Title Company', 'Solicitar datos de hipoteca actual y HOA para cierre', 'TITLE', 'HIGH'),
            ('Revisar ALTA Settlement Statement con el vendedor', 'Validar créditos, comisiones y neto estimado antes del cierre', 'CLOSING', 'HIGH'),
            ('Coordinar entrega de llaves, controles de garaje y cierre', 'Confirmar firma de escritura (Deed) y desembolso', 'CLOSING', 'HIGH')
        ) AS v(title, description, category, priority)
        WHERE NOT EXISTS (
            SELECT 1 FROM public.task_template_items i
            WHERE i.template_id = tpl_id AND lower(i.title) = lower(v.title)
        );

        -- 3. Conventional Loan Checklist
        SELECT id INTO tpl_id
        FROM public.task_templates
        WHERE org_id = org_rec.id AND name = 'Conventional Loan Checklist'
        LIMIT 1;

        IF tpl_id IS NULL THEN
            INSERT INTO public.task_templates (org_id, name, description, condition_financing_type)
            VALUES (org_rec.id, 'Conventional Loan Checklist', 'Seguimiento hipotecario para préstamos convencionales', 'CONVENTIONAL')
            RETURNING id INTO tpl_id;
        END IF;

        INSERT INTO public.task_template_items (template_id, title, description, category, priority)
        SELECT tpl_id, v.title, v.description, v.category, v.priority
        FROM (VALUES
            ('Confirmar aplicación hipotecaria dentro de 5 días (Sec. 8(b))', 'Verificar Loan Estimate inicial y documentos enviados al LO', 'FINANCING', 'HIGH'),
            ('Confirmar orden y pago de Appraisal', 'Dar seguimiento semanal al Loan Officer', 'FINANCING', 'HIGH'),
            ('Obtener Loan Approval / Commitment por escrito antes del plazo', 'Revisar condiciones pendientes de Underwriting', 'FINANCING', 'HIGH'),
            ('Verificar firma del Initial Closing Disclosure (regla TRID 3 días)', 'Confirmar acuse de recibo del comprador', 'CLOSING', 'HIGH')
        ) AS v(title, description, category, priority)
        WHERE NOT EXISTS (
            SELECT 1 FROM public.task_template_items i
            WHERE i.template_id = tpl_id AND lower(i.title) = lower(v.title)
        );

        -- 4. Cash Transaction Fast-Track
        SELECT id INTO tpl_id
        FROM public.task_templates
        WHERE org_id = org_rec.id AND name = 'Cash Transaction Fast-Track'
        LIMIT 1;

        IF tpl_id IS NULL THEN
            INSERT INTO public.task_templates (org_id, name, description, condition_financing_type)
            VALUES (org_rec.id, 'Cash Transaction Fast-Track', 'Checklist ágil para compras en efectivo sin contingencia de préstamo', 'CASH')
            RETURNING id INTO tpl_id;
        END IF;

        INSERT INTO public.task_template_items (template_id, title, description, category, priority)
        SELECT tpl_id, v.title, v.description, v.category, v.priority
        FROM (VALUES
            ('Verificar Proof of Funds (POF) actualizado del comprador', 'Confirmar fondos líquidos disponibles para el cierre', 'FINANCING', 'HIGH'),
            ('Confirmar Wire Instructions verificadas telefónicamente', 'Prevención de fraude bancario previo al cierre', 'CLOSING', 'HIGH'),
            ('Revisar HUD / Settlement Statement final de compra Cash', 'Confirmar monto exacto a transferir', 'CLOSING', 'HIGH')
        ) AS v(title, description, category, priority)
        WHERE NOT EXISTS (
            SELECT 1 FROM public.task_template_items i
            WHERE i.template_id = tpl_id AND lower(i.title) = lower(v.title)
        );

    END LOOP;
END $$;
