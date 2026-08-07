import { Span } from '@opentelemetry/api';
import { Actor } from '../entities/actor.entity';
import {
  BatchItemResult,
  CreateDisbursementInput,
  DisbursementResponse,
  ListDisbursementsQuery,
  UpdateDisbursementStatusInput,
} from '../entities/disbursement.entity';
import { Paginated } from '../entities/pagination.entity';

export interface DisbursementPort {
  Create(span: Span, actor: Actor, input: CreateDisbursementInput): Promise<DisbursementResponse>;
  CreateBatch(
    span: Span,
    actor: Actor,
    items: CreateDisbursementInput[],
  ): Promise<BatchItemResult[]>;
  List(span: Span, query: ListDisbursementsQuery): Promise<Paginated<DisbursementResponse>>;
  GetById(span: Span, id: string): Promise<DisbursementResponse>;
  UpdateStatus(
    span: Span,
    actor: Actor,
    id: string,
    input: UpdateDisbursementStatusInput,
  ): Promise<DisbursementResponse>;
  Delete(span: Span, actor: Actor, id: string): Promise<void>;
}
