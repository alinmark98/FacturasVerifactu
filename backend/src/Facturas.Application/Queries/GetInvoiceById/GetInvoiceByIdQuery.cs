using Facturas.Application.DTOs;
using MediatR;

namespace Facturas.Application.Queries.GetInvoiceById;

public record GetInvoiceByIdQuery(Guid InvoiceId) : IRequest<InvoiceDto?>;
