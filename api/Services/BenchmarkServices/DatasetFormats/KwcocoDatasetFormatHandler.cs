namespace api.Services.BenchmarkServices.DatasetFormats;

public sealed class KwcocoDatasetFormatHandler(IBenchmarkBlobReader blobReader)
    : CocoDatasetFormatHandler(blobReader)
{
    public override string Format => BenchmarkDatasetFormat.Kwcoco;
}
