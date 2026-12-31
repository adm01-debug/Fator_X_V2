import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { datahubQueryHandler } from './handler.ts';

serve(handlerComTelemetria('datahub-query', datahubQueryHandler));
